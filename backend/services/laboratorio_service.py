"""Serviço do Laboratório de Ações: registro de estratégias, fila, execução e snapshot diário.

Invariantes do contrato (Seção 5 do plano):
- TODAS as métricas percentuais são devolvidas como fração decimal (ex.: 0.123 = 12,3%).
  A formatação em % acontece exclusivamente na interface.
- A fila de execuções (`na_fila` -> `rodando` -> `concluida` | `falhou`) limita-se a
  `MAX_FILA_PENDENTES = 20` execuções simultâneas/enfileiradas.
- O veredicto de robustez segue regra fixa (sem julgamento subjetivo):
  * Inconclusivo: trades < 30
  * Frágil: sharpe_ic90[0] <= 0 OU estresse['custos em dobro']['retorno_anual'] < cdi_anual
  * Resistiu: demais casos
"""
from __future__ import annotations

import json
import logging
import math
import os
import re
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable

import numpy as np
import pandas as pd

from backend.backtest_acoes import estrategias as est
from backend.backtest_acoes.dados.base import Base
from backend.backtest_acoes.leitura import preco_volume as pv
from backend.backtest_acoes.metricas import resumo
from backend.backtest_acoes.motor import Custos, rodar
from backend.backtest_acoes.validacao import estresse, walk_forward
from backend.services import cotacoes_store, eventos_store
from backend.services.supabase_client import get_supabase

logger = logging.getLogger("b3_api")

MAX_FILA_PENDENTES = 20
TIMEOUT_EXECUCAO_SEGUNDOS = 600  # 10 minutos
AVISO_RESULTADO_PASSADO = "Resultado passado não garante resultado futuro."

SIMPLIFICACOES_MOTOR = [
    "Apenas posições compradas (sem venda a descoberto e sem alavancagem).",
    "Decisão no fechamento do pregão t e execução na abertura de t+1 (atraso mínimo de 1 pregão).",
    "Proventos creditados em caixa na data ex (simplificação frente à data de pagamento).",
    "Stops verificados contra a mínima diária; em gap de baixa, saída simulada no preço de abertura.",
    "Ações sem negócio por 20 pregões consecutivos são encerradas com deságio de 50%.",
]

_TICKER_RE = re.compile(r"^[A-Z]{4,5}[0-9]{1,2}$")


class FilaCheiaError(RuntimeError):
    """Lançada quando o limite de execuções pendentes na fila é atingido."""


class ExecucaoNaoEncontradaError(KeyError):
    """Lançada quando uma execução solicitada não existe."""


@dataclass(frozen=True)
class ParametroSpec:
    nome: str
    label: str
    tipo: str  # "int" | "float" | "str"
    min: float | int | None
    max: float | int | None
    padrao: Any
    passo: float | int | None = None

    def para_dict(self) -> dict[str, Any]:
        return {
            "nome": self.nome,
            "label": self.label,
            "tipo": self.tipo,
            "min": self.min,
            "max": self.max,
            "padrao": self.padrao,
            "passo": self.passo,
        }


@dataclass(frozen=True)
class EstrategiaSpec:
    id: str
    nome: str
    descricao: str
    classe: type
    parametros: tuple[ParametroSpec, ...]
    grade_wf: dict[str, list[Any]]

    def para_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "nome": self.nome,
            "descricao": self.descricao,
            "parametros": [p.para_dict() for p in self.parametros],
        }


ESTRATEGIAS: dict[str, EstrategiaSpec] = {
    "tendencia": EstrategiaSpec(
        id="tendencia",
        nome="Tendência (Rompimento Donchian)",
        descricao="Compra rompimentos da máxima do canal acima da média longa, com stop inicial em ATR.",
        classe=est.Tendencia,
        parametros=(
            ParametroSpec("canal", "Canal de entrada (pregões)", "int", 5, 120, 20, 1),
            ParametroSpec("saida", "Canal de saída (pregões)", "int", 2, 60, 10, 1),
            ParametroSpec("longa", "Média longa (pregões)", "int", 50, 300, 200, 10),
            ParametroSpec("max_posicoes", "Máx. posições simultâneas", "int", 1, 30, 10, 1),
            ParametroSpec("stop_atr", "Stop inicial (× ATR)", "float", 0.5, 10.0, 3.0, 0.5),
            ParametroSpec("volume_min", "Volume relativo mínimo (0 = desativado)", "float", 0.0, 5.0, 0.0, 0.25),
        ),
        grade_wf={"canal": [15, 20, 40], "saida": [5, 10]},
    ),
    "reversao_media": EstrategiaSpec(
        id="reversao_media",
        nome="Reversão à Média (RSI Curto)",
        descricao="Compra ações acima da média longa com RSI curto sobrevendido e encerra quando o RSI normaliza.",
        classe=est.ReversaoMedia,
        parametros=(
            ParametroSpec("n_rsi", "Período do RSI", "int", 2, 14, 2, 1),
            ParametroSpec("entrada", "RSI máximo de entrada", "float", 1.0, 40.0, 10.0, 1.0),
            ParametroSpec("saida", "RSI de saída", "float", 40.0, 95.0, 60.0, 5.0),
            ParametroSpec("longa", "Média longa (pregões)", "int", 50, 300, 200, 10),
            ParametroSpec("max_posicoes", "Máx. posições simultâneas", "int", 1, 30, 10, 1),
        ),
        grade_wf={"entrada": [5.0, 10.0, 15.0], "saida": [55.0, 70.0]},
    ),
    "momentum": EstrategiaSpec(
        id="momentum",
        nome="Momentum Mensal",
        descricao="Seleciona mensalmente as ações com maior retorno acumulado na janela, pulando o último mês.",
        classe=est.Momentum,
        parametros=(
            ParametroSpec("janela", "Janela de retorno (pregões)", "int", 60, 300, 252, 21),
            ParametroSpec("pular", "Pregões recentes a pular", "int", 0, 63, 21, 1),
            ParametroSpec("n_acoes", "Quantidade de ações", "int", 1, 30, 10, 1),
        ),
        grade_wf={"janela": [126, 252], "n_acoes": [5, 10, 15]},
    ),
    "comprar_e_manter": EstrategiaSpec(
        id="comprar_e_manter",
        nome="Comprar e Manter (Referência)",
        descricao="Mantém posição comprada contínua em um único ativo ou ETF (ex.: BOVA11) como referência.",
        classe=est.ComprarEManter,
        parametros=(
            ParametroSpec("ticker", "Ticker B3 (ex.: BOVA11, PETR4)", "str", 4, 8, "BOVA11", None),
            ParametroSpec("peso", "Alocação do capital (fração)", "float", 0.1, 1.0, 0.99, 0.05),
        ),
        grade_wf={"peso": [0.99]},
    ),
}

# Store em memória (fallback quando Supabase não está configurado ou em testes)
_MEM_LOCK = threading.Lock()
_MEM_JOBS: dict[str, dict[str, Any]] = {}
_INLINE_EXECUTOR = ThreadPoolExecutor(max_workers=1, thread_name_prefix="lab-worker")


def _limpar_fila_memoria() -> None:
    """Uso em testes: limpa a fila em memória."""
    with _MEM_LOCK:
        _MEM_JOBS.clear()


def listar_estrategias() -> list[dict[str, Any]]:
    return [spec.para_dict() for spec in ESTRATEGIAS.values()]


def _f(v: Any) -> float | None:
    """Converte número para float finito ou None (seguro para JSON)."""
    if v is None:
        return None
    try:
        val = float(v)
    except (TypeError, ValueError):
        return None
    return val if math.isfinite(val) else None


def validar_parametros_estrategia(estrategia_id: str, params: dict[str, Any] | None) -> dict[str, Any]:
    """Valida e normaliza os parâmetros de uma estratégia com erros claros em PT-BR."""
    if estrategia_id not in ESTRATEGIAS:
        disponiveis = ", ".join(ESTRATEGIAS.keys())
        raise ValueError(f"Estratégia desconhecida: '{estrategia_id}'. Opções válidas: {disponiveis}.")

    spec = ESTRATEGIAS[estrategia_id]
    por_nome = {p.nome: p for p in spec.parametros}
    recebidos = params or {}

    desconhecidos = sorted(set(recebidos.keys()) - set(por_nome.keys()))
    if desconhecidos:
        raise ValueError(
            f"Parâmetro(s) inválido(s) para '{estrategia_id}': {', '.join(desconhecidos)}."
        )

    validados: dict[str, Any] = {}
    for p in spec.parametros:
        bruto = recebidos.get(p.nome, p.padrao)
        if bruto is None:
            bruto = p.padrao

        if p.tipo == "int":
            if isinstance(bruto, bool) or not isinstance(bruto, (int, float)):
                raise ValueError(f"Parâmetro '{p.nome}' deve ser um número inteiro.")
            if isinstance(bruto, float) and not bruto.is_integer():
                raise ValueError(f"Parâmetro '{p.nome}' deve ser um número inteiro (recebido: {bruto}).")
            val = int(bruto)
            if p.min is not None and val < p.min:
                raise ValueError(f"Parâmetro '{p.nome}' deve ser no mínimo {p.min} (recebido: {val}).")
            if p.max is not None and val > p.max:
                raise ValueError(f"Parâmetro '{p.nome}' deve ser no máximo {p.max} (recebido: {val}).")
            validados[p.nome] = val
        elif p.tipo == "float":
            if isinstance(bruto, bool) or not isinstance(bruto, (int, float)):
                raise ValueError(f"Parâmetro '{p.nome}' deve ser um número.")
            val_f = float(bruto)
            if not math.isfinite(val_f):
                raise ValueError(f"Parâmetro '{p.nome}' deve ser finito.")
            if p.min is not None and val_f < p.min:
                raise ValueError(f"Parâmetro '{p.nome}' deve ser no mínimo {p.min} (recebido: {val_f}).")
            if p.max is not None and val_f > p.max:
                raise ValueError(f"Parâmetro '{p.nome}' deve ser no máximo {p.max} (recebido: {val_f}).")
            validados[p.nome] = val_f
        elif p.tipo == "str":
            val_s = str(bruto).strip().upper().replace(".SA", "")
            if p.nome == "ticker" and not _TICKER_RE.match(val_s):
                raise ValueError("Parâmetro 'ticker' deve estar no formato B3 (ex.: BOVA11, PETR4).")
            validados[p.nome] = val_s

    # Regras cruzadas por estratégia
    if estrategia_id == "reversao_media" and validados["saida"] <= validados["entrada"]:
        raise ValueError("Em Reversão à Média, o RSI de saída deve ser maior que o RSI de entrada.")
    if estrategia_id == "momentum" and validados["pular"] >= validados["janela"]:
        raise ValueError("Em Momentum, 'pular' deve ser menor que 'janela'.")

    return validados


def _instanciar_estrategia(estrategia_id: str, params_validados: dict[str, Any]) -> Callable[[], Any]:
    spec = ESTRATEGIAS[estrategia_id]
    kwargs = dict(params_validados)
    if estrategia_id == "tendencia" and kwargs.get("volume_min", 0.0) <= 0:
        kwargs["volume_min"] = None
    return lambda: spec.classe(**kwargs)


def _construir_custos(custos_dict: dict[str, Any] | None) -> Custos:
    c = custos_dict or {}
    return Custos(
        taxas_b3=float(c.get("taxas_b3", 0.0003)),
        corretagem=float(c.get("corretagem", 0.0)),
        slippage=float(c.get("slippage", 0.0005)),
        participacao_max=float(c.get("participacao_max", 0.05)),
    )


def _serializar_metricas(m: dict[str, Any], retorno_total: float | None = None) -> dict[str, Any]:
    lo, hi = m.get("sharpe_ic90", (None, None))
    out: dict[str, Any] = {
        "retorno_anual": _f(m.get("retorno_anual")),
        "cdi_anual": _f(m.get("cdi_anual")),
        "volatilidade": _f(m.get("volatilidade")),
        "sharpe": _f(m.get("sharpe")),
        "sharpe_ic90": [_f(lo), _f(hi)],
        "drawdown_max": _f(m.get("drawdown_max")),
        "calmar": _f(m.get("calmar")),
        "trades": int(m.get("trades", 0)),
        "acerto": _f(m.get("acerto")),
        "fator_lucro": _f(m.get("fator_lucro")),
        "giro_anual": _f(m.get("giro_anual")),
        "exposicao_media": _f(m.get("exposicao_media")),
        "custos_totais": _f(m.get("custos_totais")),
    }
    if retorno_total is not None:
        out["retorno_total"] = _f(retorno_total)
    return out


def calcular_veredicto_robustez(
    trades: int,
    sharpe_ic90: list[float | None] | tuple[float | None, float | None],
    retorno_estresse_dobro: float | None,
    cdi_anual: float | None,
) -> dict[str, Any]:
    """Regra fixa e determinística do veredicto de robustez (Tarefa 8)."""
    if trades < 30:
        return {
            "status": "Inconclusivo",
            "motivos": [
                f"Amostra insuficiente: {trades} operações registradas (mínimo exigido: 30)."
            ],
        }

    motivos: list[str] = []
    ic_lo = sharpe_ic90[0] if sharpe_ic90 and len(sharpe_ic90) >= 1 else None
    if ic_lo is None or ic_lo <= 0:
        motivos.append(
            "O intervalo de 90% do Sharpe inclui zero — o resultado pode ser explicado por acaso."
        )
    if (
        retorno_estresse_dobro is not None
        and cdi_anual is not None
        and retorno_estresse_dobro < cdi_anual
    ):
        motivos.append(
            "Com custos em dobro, o retorno anual ficou abaixo do CDI do período."
        )

    if motivos:
        return {"status": "Frágil", "motivos": motivos}

    return {
        "status": "Resistiu",
        "motivos": [
            f"Amostra com {trades} operações, IC 90% do Sharpe acima de zero e retorno acima do CDI mesmo com custos em dobro."
        ],
    }


def executar_backtest_em_base(
    base: Base,
    estrategia_id: str,
    parametros: dict[str, Any],
    capital: float = 100_000.0,
    custos: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Executa o backtest completo sobre uma `Base` e devolve payload JSON-safe (frações)."""
    if len(base.datas) < 5:
        raise ValueError("Período muito curto para backtest (mínimo de 5 pregões na base).")

    params_ok = validar_parametros_estrategia(estrategia_id, parametros)
    fabrica = _instanciar_estrategia(estrategia_id, params_ok)
    custos_obj = _construir_custos(custos)

    if estrategia_id == "comprar_e_manter" and params_ok["ticker"] not in base.tickers:
        raise ValueError(
            f"Ticker '{params_ok['ticker']}' não encontrado na base COTAHIST para o período selecionado."
        )

    res = rodar(base, fabrica(), capital=capital, custos=custos_obj)
    met = resumo(res, base.cdi_diario)
    ret_total = float(res.patrimonio.iloc[-1] / res.patrimonio.iloc[0] - 1.0)
    metricas_json = _serializar_metricas(met, retorno_total=ret_total)

    # Curvas comparativas alinhadas (Patrimônio, CDI e BOVA11)
    pat = res.patrimonio
    dd = pat / pat.cummax() - 1.0
    cdi_fator = (1.0 + base.cdi_diario.reindex(pat.index).fillna(0.0)).cumprod()
    cdi_curva = capital * (cdi_fator / cdi_fator.iloc[0])

    bench_curva: pd.Series | None = None
    benchmark_nome: str | None = None
    if "BOVA11" in base.tickers:
        bova = base.ajustado["fechamento"]["BOVA11"].reindex(pat.index).ffill()
        if bova.notna().any():
            primeiro_valido = bova.dropna().iloc[0]
            if primeiro_valido > 0:
                bench_curva = capital * (bova / primeiro_valido)
                benchmark_nome = "BOVA11"

    curva = []
    for idx_dt, val in pat.items():
        ponto = {
            "data": pd.Timestamp(idx_dt).date().isoformat(),
            "patrimonio": round(float(val), 2),
            "cdi": round(float(cdi_curva.loc[idx_dt]), 2),
            "benchmark": (
                round(float(bench_curva.loc[idx_dt]), 2)
                if bench_curva is not None and pd.notna(bench_curva.loc[idx_dt])
                else None
            ),
            "drawdown": _f(dd.loc[idx_dt]),
        }
        curva.append(ponto)

    trades_json = []
    for tr in res.trades.itertuples(index=False):
        ret_trade = (tr.preco_saida / tr.preco_medio - 1.0) if tr.preco_medio else None
        trades_json.append(
            {
                "ticker": str(tr.ticker),
                "entrada": pd.Timestamp(tr.entrada).date().isoformat(),
                "saida": pd.Timestamp(tr.saida).date().isoformat(),
                "quantidade": int(tr.quantidade),
                "preco_medio": round(float(tr.preco_medio), 4),
                "preco_saida": round(float(tr.preco_saida), 4),
                "resultado": round(float(tr.resultado), 2),
                "retorno": _f(ret_trade),
                "motivo": str(tr.motivo),
            }
        )

    return {
        "tipo": "backtest",
        "estrategia": estrategia_id,
        "parametros": params_ok,
        "capital_inicial": float(capital),
        "patrimonio_final": round(float(pat.iloc[-1]), 2),
        "benchmark_nome": benchmark_nome,
        "metricas": metricas_json,
        "curva": curva,
        "trades": trades_json,
        "simplificacoes": SIMPLIFICACOES_MOTOR,
        "aviso": AVISO_RESULTADO_PASSADO,
    }


def executar_robustez_em_base(
    base: Base,
    estrategia_id: str,
    parametros: dict[str, Any],
    capital: float = 100_000.0,
    custos: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Executa testes de estresse, IC do Sharpe e walk-forward fora da amostra."""
    if len(base.datas) < 30:
        raise ValueError("Histórico muito curto para teste de robustez (mínimo de 30 pregões).")

    params_ok = validar_parametros_estrategia(estrategia_id, parametros)
    spec = ESTRATEGIAS[estrategia_id]
    fabrica = _instanciar_estrategia(estrategia_id, params_ok)
    custos_obj = _construir_custos(custos)

    if estrategia_id == "comprar_e_manter" and params_ok["ticker"] not in base.tickers:
        raise ValueError(
            f"Ticker '{params_ok['ticker']}' não encontrado na base COTAHIST para o período selecionado."
        )

    # 1. Estresse (base, custos em dobro, um pregão de atraso)
    df_estresse = estresse(base, fabrica, custos=custos_obj)
    cenarios_estresse: list[dict[str, Any]] = []
    metricas_por_cenario: dict[str, dict[str, Any]] = {}
    for nome_cenario, linha in df_estresse.iterrows():
        m_dict = _serializar_metricas(linha.to_dict())
        metricas_por_cenario[str(nome_cenario)] = m_dict
        cenarios_estresse.append({"cenario": str(nome_cenario), **m_dict})

    base_met = metricas_por_cenario["base"]
    dobro_met = metricas_por_cenario["custos em dobro"]
    veredicto = calcular_veredicto_robustez(
        trades=int(base_met["trades"]),
        sharpe_ic90=base_met["sharpe_ic90"],
        retorno_estresse_dobro=dobro_met["retorno_anual"],
        cdi_anual=base_met["cdi_anual"],
    )

    # 2. Walk-forward fora da amostra
    wf_payload: dict[str, Any] | None = None
    wf_aviso: str | None = None
    n_dias = len(base.datas)

    if n_dias >= 252:
        treino = 504 if n_dias >= 630 else max(126, int(n_dias * 0.6))
        teste = 126 if n_dias >= 630 else max(42, int(n_dias * 0.2))
        grade_wf = dict(spec.grade_wf)
        if estrategia_id == "comprar_e_manter":
            grade_wf = {"ticker": [params_ok["ticker"]], "peso": [params_ok["peso"]]}
        try:
            fora, escolhas = walk_forward(
                base,
                spec.classe,
                grade_wf,
                treino=treino,
                teste=teste,
                capital=capital,
                custos=custos_obj,
            )
            curva_wf_s = capital * (1.0 + fora).cumprod()
            cdi_wf = base.cdi_diario.reindex(fora.index).fillna(0.0)
            cdi_wf_curva = capital * (1.0 + cdi_wf).cumprod()
            anos_wf = max(len(fora) / 252.0, 1e-6)
            ret_anual_wf = float((curva_wf_s.iloc[-1] / capital) ** (1.0 / anos_wf) - 1.0)
            cdi_anual_wf = float((1.0 + cdi_wf).prod() ** (1.0 / anos_wf) - 1.0)
            dd_wf = float((curva_wf_s / curva_wf_s.cummax() - 1.0).min())
            exc_wf = fora - cdi_wf
            std_wf = float(exc_wf.std(ddof=1)) if len(exc_wf) > 1 else 0.0
            sharpe_wf = float(exc_wf.mean() / std_wf * np.sqrt(252)) if std_wf > 1e-12 else None

            escolhas_json = []
            for row in escolhas.to_dict(orient="records"):
                limpa: dict[str, Any] = {}
                for k, v in row.items():
                    if k == "inicio_teste":
                        limpa[k] = pd.Timestamp(v).date().isoformat()
                    elif isinstance(v, (float, np.floating)):
                        limpa[k] = _f(v)
                    elif isinstance(v, (int, np.integer)):
                        limpa[k] = int(v)
                    else:
                        limpa[k] = str(v)
                escolhas_json.append(limpa)

            wf_payload = {
                "treino_pregoes": treino,
                "teste_pregoes": teste,
                "metricas_fora_amostra": {
                    "retorno_anual": _f(ret_anual_wf),
                    "cdi_anual": _f(cdi_anual_wf),
                    "sharpe": _f(sharpe_wf),
                    "drawdown_max": _f(dd_wf),
                },
                "curva": [
                    {
                        "data": pd.Timestamp(dt).date().isoformat(),
                        "patrimonio": round(float(curva_wf_s.loc[dt]), 2),
                        "cdi": round(float(cdi_wf_curva.loc[dt]), 2),
                    }
                    for dt in curva_wf_s.index
                ],
                "janelas": escolhas_json,
            }
        except Exception as e:
            wf_aviso = f"Walk-forward indisponível para esta janela: {e}"
    else:
        wf_aviso = "Histórico inferior a 252 pregões: walk-forward fora da amostra não pôde ser calculado."

    return {
        "tipo": "robustez",
        "estrategia": estrategia_id,
        "parametros": params_ok,
        "veredicto": veredicto,
        "metricas_base": base_met,
        "estresse": cenarios_estresse,
        "walk_forward": wf_payload,
        "walk_forward_aviso": wf_aviso,
        "simplificacoes": SIMPLIFICACOES_MOTOR,
        "aviso": AVISO_RESULTADO_PASSADO,
    }


# ── Status & Leitura Diária do Mercado ─────────────────────────────────────


def _arquivo_snapshot_mercado(data_dir: Path | str | None = None) -> Path:
    return cotacoes_store.diretorio_dados(data_dir) / "mercado_snapshot.json"


def _arquivo_status_cache(data_dir: Path | str | None = None) -> Path:
    return cotacoes_store.diretorio_dados(data_dir) / "status_cache.json"


def obter_status(data_dir: Path | str | None = None) -> dict[str, Any]:
    """Status da base carregada: primeiro/último pregão, total de ações e eventos suspeitos."""
    st = cotacoes_store.status_base(data_dir=data_dir)
    eventos_suspeitos = 0

    cache_arq = _arquivo_status_cache(data_dir)
    if cache_arq.exists():
        try:
            cache = json.loads(cache_arq.read_text(encoding="utf-8"))
            if cache.get("ultimo_pregao") == st["ultimo_pregao"]:
                eventos_suspeitos = int(cache.get("eventos_suspeitos", 0))
        except Exception:
            pass

    return {
        "ultimo_pregao": st["ultimo_pregao"],
        "primeiro_pregao": st["primeiro_pregao"],
        "acoes": int(st["acoes"]),
        "eventos_suspeitos": eventos_suspeitos,
    }


def calcular_snapshot_mercado(data_dir: Path | str | None = None) -> dict[str, Any]:
    """Pré-calcula a leitura do mercado após o fechamento e grava em disco + Supabase.

    Nunca deve rodar em cima do request HTTP normal; chamado pelo worker/job diário.
    """
    st = cotacoes_store.status_base(data_dir=data_dir)
    if not st["ultimo_pregao"]:
        vazio = {
            "data": None,
            "amplitude_200": None,
            "altas": 0,
            "baixas": 0,
            "estaveis": 0,
            "total_ativos": 0,
            "destaques": [],
        }
        return vazio

    ultimo_dt = date.fromisoformat(st["ultimo_pregao"])
    inicio_dt = ultimo_dt - timedelta(days=430)  # ~260-290 pregões para MM200 + folga
    eventos = eventos_store.carregar_eventos(data_dir=data_dir)
    base = cotacoes_store.carregar_base(
        inicio=inicio_dt,
        fim=ultimo_dt,
        eventos=eventos,
        data_dir=data_dir,
    )

    suspeitas = eventos_store.verificar_suspeitas(base)
    status_cache = {
        "ultimo_pregao": st["ultimo_pregao"],
        "eventos_suspeitos": int(len(suspeitas)),
        "tickers_suspeitos": sorted(suspeitas["ticker"].unique().tolist()) if not suspeitas.empty else [],
    }
    cache_arq = _arquivo_status_cache(data_dir)
    cache_arq.parent.mkdir(parents=True, exist_ok=True)
    cache_arq.write_text(json.dumps(status_cache, ensure_ascii=False), encoding="utf-8")

    f = base.ajustado["fechamento"]
    h = base.ajustado["maxima"]
    mi = base.ajustado["minima"]
    q = base.ajustado["quantidade"]
    fin = base.bruto["financeiro"]

    amp_s = pv.amplitude_mercado(f, n=200)
    amp_hoje = _f(amp_s.iloc[-1]) if not amp_s.empty else None

    ret_dia = f.pct_change(fill_method=None).iloc[-1]
    vr_hoje = pv.volume_relativo(q, n=20).iloc[-1]
    cmf_hoje = pv.fluxo_chaikin(h, mi, f, q, n=20).iloc[-1]
    canal20_hoje = pv.canal_superior(h, n=20).iloc[-1]
    mm200_hoje = pv.media(f, 200).iloc[-1]
    fin_med20 = fin.fillna(0).rolling(20, min_periods=1).median().iloc[-1]
    fech_bruto = base.bruto["fechamento"].iloc[-1]
    fin_hoje = fin.iloc[-1]

    ativos_hoje = fech_bruto.dropna().index.tolist()
    altas = int((ret_dia.reindex(ativos_hoje) > 0).sum())
    baixas = int((ret_dia.reindex(ativos_hoje) < 0).sum())
    estaveis = int((ret_dia.reindex(ativos_hoje) == 0).sum())

    # Filtra universo líquido (top 80 por financeiro mediano 20D) para destaques limpos
    liquidos = fin_med20.reindex(ativos_hoje).dropna()
    liquidos = liquidos[liquidos >= 1_000_000].sort_values(ascending=False).head(80)
    if liquidos.empty:
        liquidos = fin_med20.reindex(ativos_hoje).dropna().sort_values(ascending=False).head(50)

    destaques: list[dict[str, Any]] = []
    for ticker in liquidos.index:
        var = _f(ret_dia.get(ticker))
        vr = _f(vr_hoje.get(ticker))
        cmf = _f(cmf_hoje.get(ticker))
        fech_a = _f(f.iloc[-1].get(ticker))
        c20 = _f(canal20_hoje.get(ticker))
        m200 = _f(mm200_hoje.get(ticker))
        nova_max = bool(fech_a is not None and c20 is not None and fech_a > c20)
        acima_200 = bool(fech_a is not None and m200 is not None and fech_a > m200)
        destaques.append(
            {
                "ticker": str(ticker),
                "fechamento": _f(fech_bruto.get(ticker)),
                "variacao_dia": var,
                "volume_relativo": vr,
                "cmf": cmf,
                "nova_maxima_20d": nova_max,
                "acima_mm200": acima_200,
                "financeiro": _f(fin_hoje.get(ticker)),
            }
        )

    # Ordena por destaque: volume anormal ou maior variação absoluta
    destaques.sort(
        key=lambda x: (
            abs(x["variacao_dia"] or 0.0) + max(0.0, (x["volume_relativo"] or 1.0) - 1.0) * 0.02
        ),
        reverse=True,
    )

    payload = {
        "data": pd.Timestamp(base.datas[-1]).date().isoformat(),
        "amplitude_200": amp_hoje,
        "altas": altas,
        "baixas": baixas,
        "estaveis": estaveis,
        "total_ativos": len(ativos_hoje),
        "destaques": destaques[:40],
    }

    snap_arq = _arquivo_snapshot_mercado(data_dir)
    snap_arq.parent.mkdir(parents=True, exist_ok=True)
    tmp = snap_arq.with_name(f".{snap_arq.name}.{os.getpid()}.tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    os.replace(tmp, snap_arq)

    sb = get_supabase()
    if sb is not None and payload["data"]:
        try:
            sb.table("laboratorio_mercado_snapshot").upsert(
                {"data": payload["data"], "payload": payload},
                on_conflict="data",
            ).execute()
        except Exception as e:
            logger.warning("Falha ao gravar snapshot de mercado no Supabase: %s", e)

    return payload


def obter_leitura_mercado(data_dir: Path | str | None = None) -> dict[str, Any]:
    """Lê o snapshot pré-calculado do último pregão (sem cálculo pesado no request)."""
    snap_arq = _arquivo_snapshot_mercado(data_dir)
    if snap_arq.exists():
        try:
            return json.loads(snap_arq.read_text(encoding="utf-8"))
        except Exception as e:
            logger.warning("Snapshot local de mercado corrompido: %s", e)

    sb = get_supabase()
    if sb is not None:
        try:
            resp = (
                sb.table("laboratorio_mercado_snapshot")
                .select("payload")
                .order("data", desc=True)
                .limit(1)
                .execute()
            )
            if resp.data and resp.data[0].get("payload"):
                return resp.data[0]["payload"]
        except Exception as e:
            logger.warning("Falha ao ler snapshot de mercado do Supabase: %s", e)

    return {
        "data": None,
        "amplitude_200": None,
        "altas": 0,
        "baixas": 0,
        "estaveis": 0,
        "total_ativos": 0,
        "destaques": [],
    }


# ── Fila de Execuções (Supabase com fallback em memória) ───────────────────


def _usar_supabase() -> bool:
    return get_supabase() is not None


def _contar_fila_ativa() -> int:
    sb = get_supabase()
    if sb is not None:
        try:
            resp = (
                sb.table("laboratorio_execucoes")
                .select("id", count="exact")
                .in_("status", ["na_fila", "rodando"])
                .execute()
            )
            if resp.count is not None:
                return int(resp.count)
            return len(resp.data or [])
        except Exception as e:
            logger.warning("Falha ao contar fila no Supabase (fallback memória): %s", e)
    with _MEM_LOCK:
        return sum(1 for j in _MEM_JOBS.values() if j["status"] in ("na_fila", "rodando"))


def criar_execucao(
    *,
    tipo: str,
    estrategia: str,
    parametros: dict[str, Any],
    inicio: str,
    fim: str,
    capital: float = 100_000.0,
    custos: dict[str, Any] | None = None,
    despachar_inline: bool | None = None,
    data_dir: Path | str | None = None,
) -> dict[str, Any]:
    """Valida, verifica limite da fila e grava nova execução com status `na_fila`."""
    if tipo not in ("backtest", "robustez"):
        raise ValueError("Tipo de execução inválido. Use 'backtest' ou 'robustez'.")

    params_ok = validar_parametros_estrategia(estrategia, parametros)
    d_ini = date.fromisoformat(inicio)
    d_fim = date.fromisoformat(fim)
    if d_fim <= d_ini:
        raise ValueError("A data final deve ser posterior à data inicial.")
    if capital < 1_000 or capital > 1_000_000_000:
        raise ValueError("O capital inicial deve estar entre R$ 1.000 e R$ 1.000.000.000.")

    pendentes = _contar_fila_ativa()
    if pendentes >= MAX_FILA_PENDENTES:
        raise FilaCheiaError(
            f"Fila de simulações cheia ({pendentes}/{MAX_FILA_PENDENTES} em andamento). Tente novamente em instantes."
        )

    exec_id = str(uuid.uuid4())
    agora_iso = datetime.now(timezone.utc).isoformat()
    registro = {
        "id": exec_id,
        "tipo": tipo,
        "estrategia": estrategia,
        "parametros": params_ok,
        "inicio": inicio,
        "fim": fim,
        "capital": float(capital),
        "custos": custos or {},
        "status": "na_fila",
        "progresso": 0.0,
        "resultado": None,
        "erro": None,
        "criada_em": agora_iso,
        "iniciada_em": None,
        "concluida_em": None,
    }

    gravou_sb = False
    sb = get_supabase()
    if sb is not None:
        try:
            sb.table("laboratorio_execucoes").insert(registro).execute()
            gravou_sb = True
        except Exception as e:
            logger.warning("Falha ao inserir execução no Supabase (usando fila em memória): %s", e)

    if not gravou_sb:
        with _MEM_LOCK:
            _MEM_JOBS[exec_id] = dict(registro)

    # Por padrão, o executor em background de 1 worker processa a fila mantendo o
    # contrato assíncrono (202 + polling) em deploys de container único (Railway).
    # Quando houver worker dedicado em processo separado, definir
    # `LABORATORIO_EXTERNAL_WORKER=1` (ou `LABORATORIO_INLINE_WORKER=0`).
    if despachar_inline is None:
        ext_flag = os.getenv("LABORATORIO_EXTERNAL_WORKER", "").strip().lower()
        env_flag = os.getenv("LABORATORIO_INLINE_WORKER")
        if ext_flag in ("1", "true", "yes"):
            despachar_inline = False
        elif env_flag is not None:
            despachar_inline = env_flag.strip().lower() in ("1", "true", "yes")
        else:
            despachar_inline = True

    if despachar_inline:
        _INLINE_EXECUTOR.submit(processar_execucao_por_id, exec_id, data_dir)

    return {"id": exec_id, "status": "na_fila"}


def obter_execucao(exec_id: str) -> dict[str, Any]:
    """Retorna o estado atual de uma execução (`na_fila` | `rodando` | `concluida` | `falhou`)."""
    sb = get_supabase()
    if sb is not None:
        try:
            resp = (
                sb.table("laboratorio_execucoes")
                .select("*")
                .eq("id", exec_id)
                .limit(1)
                .execute()
            )
            if resp.data:
                return _formatar_resposta_execucao(resp.data[0])
        except Exception as e:
            logger.warning("Falha ao consultar execução %s no Supabase: %s", exec_id, e)

    with _MEM_LOCK:
        job = _MEM_JOBS.get(exec_id)
        if job is not None:
            return _formatar_resposta_execucao(dict(job))

    raise ExecucaoNaoEncontradaError(f"Execução '{exec_id}' não encontrada.")


def _formatar_resposta_execucao(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(row["id"]),
        "tipo": row.get("tipo"),
        "estrategia": row.get("estrategia"),
        "status": row.get("status"),
        "progresso": float(row.get("progresso") or 0.0),
        "erro": row.get("erro"),
        "resultado": row.get("resultado"),
        "criada_em": row.get("criada_em"),
        "iniciada_em": row.get("iniciada_em"),
        "concluida_em": row.get("concluida_em"),
    }


def _atualizar_execucao(exec_id: str, campos: dict[str, Any]) -> None:
    sb = get_supabase()
    atualizou_sb = False
    if sb is not None:
        try:
            sb.table("laboratorio_execucoes").update(campos).eq("id", exec_id).execute()
            atualizou_sb = True
        except Exception as e:
            logger.warning("Falha ao atualizar execução %s no Supabase: %s", exec_id, e)
    if not atualizou_sb:
        with _MEM_LOCK:
            if exec_id in _MEM_JOBS:
                _MEM_JOBS[exec_id].update(campos)


def _carregar_registro_bruto(exec_id: str) -> dict[str, Any] | None:
    sb = get_supabase()
    if sb is not None:
        try:
            resp = (
                sb.table("laboratorio_execucoes")
                .select("*")
                .eq("id", exec_id)
                .limit(1)
                .execute()
            )
            if resp.data:
                return resp.data[0]
        except Exception as e:
            logger.warning("Falha ao carregar registro %s do Supabase: %s", exec_id, e)
    with _MEM_LOCK:
        job = _MEM_JOBS.get(exec_id)
        return dict(job) if job is not None else None


def reclamar_proxima_execucao() -> dict[str, Any] | None:
    """Reclama atomicamente 1 execução `na_fila` -> `rodando` (usado pelo worker)."""
    agora_iso = datetime.now(timezone.utc).isoformat()
    sb = get_supabase()
    if sb is not None:
        try:
            pendentes = (
                sb.table("laboratorio_execucoes")
                .select("*")
                .eq("status", "na_fila")
                .order("criada_em", desc=False)
                .limit(5)
                .execute()
            )
            for cand in pendentes.data or []:
                claimed = (
                    sb.table("laboratorio_execucoes")
                    .update({"status": "rodando", "iniciada_em": agora_iso, "progresso": 0.1})
                    .eq("id", cand["id"])
                    .eq("status", "na_fila")
                    .execute()
                )
                if claimed.data:
                    return claimed.data[0]
            return None
        except Exception as e:
            logger.warning("Falha ao reclamar execução no Supabase: %s", e)

    with _MEM_LOCK:
        candidatos = sorted(
            (j for j in _MEM_JOBS.values() if j["status"] == "na_fila"),
            key=lambda x: x["criada_em"],
        )
        if not candidatos:
            return None
        escolhido = candidatos[0]
        escolhido["status"] = "rodando"
        escolhido["iniciada_em"] = agora_iso
        escolhido["progresso"] = 0.1
        return dict(escolhido)


def recuperar_execucoes_travadas(timeout_segundos: int = TIMEOUT_EXECUCAO_SEGUNDOS) -> int:
    """Marca como `falhou` execuções presas em `rodando` acima do limite de timeout."""
    limite = datetime.now(timezone.utc) - timedelta(seconds=timeout_segundos)
    limite_iso = limite.isoformat()
    agora_iso = datetime.now(timezone.utc).isoformat()
    msg_erro = f"Execução interrompida por exceder o limite de {timeout_segundos // 60} minutos."

    sb = get_supabase()
    if sb is not None:
        try:
            resp = (
                sb.table("laboratorio_execucoes")
                .update({"status": "falhou", "erro": msg_erro, "concluida_em": agora_iso})
                .eq("status", "rodando")
                .lt("iniciada_em", limite_iso)
                .execute()
            )
            return len(resp.data or [])
        except Exception as e:
            logger.warning("Falha ao recuperar execuções travadas no Supabase: %s", e)

    recuperadas = 0
    with _MEM_LOCK:
        for j in _MEM_JOBS.values():
            if j["status"] == "rodando" and j.get("iniciada_em") and j["iniciada_em"] < limite_iso:
                j["status"] = "falhou"
                j["erro"] = msg_erro
                j["concluida_em"] = agora_iso
                recuperadas += 1
    return recuperadas


def processar_execucao(job: dict[str, Any], data_dir: Path | str | None = None) -> dict[str, Any]:
    """Executa um job já reclamado (ou carrega a base, executa e grava resultado/erro)."""
    exec_id = str(job["id"])
    agora_iso = datetime.now(timezone.utc).isoformat()
    if job.get("status") != "rodando":
        _atualizar_execucao(exec_id, {"status": "rodando", "iniciada_em": agora_iso, "progresso": 0.1})

    try:
        eventos = eventos_store.carregar_eventos(data_dir=data_dir)
        base_bruta = cotacoes_store.carregar_base(
            inicio=job["inicio"],
            fim=job["fim"],
            eventos=eventos,
            data_dir=data_dir,
        )
        # Quarentena de ativos com saltos sem evento explicado (Tarefa 3)
        quarentena = eventos_store.tickers_em_quarentena(base_bruta)
        if quarentena:
            logger.info(
                "Execução %s: excluindo %d ativo(s) em quarentena por salto suspeito.",
                exec_id,
                len(quarentena),
            )
            base = cotacoes_store.carregar_base(
                inicio=job["inicio"],
                fim=job["fim"],
                eventos=eventos,
                cdi_diario=base_bruta.cdi_diario,
                tickers_excluir=quarentena,
                data_dir=data_dir,
            )
        else:
            base = base_bruta

        _atualizar_execucao(exec_id, {"progresso": 0.4})

        if job["tipo"] == "robustez":
            resultado = executar_robustez_em_base(
                base,
                estrategia_id=job["estrategia"],
                parametros=job.get("parametros") or {},
                capital=float(job.get("capital") or 100_000.0),
                custos=job.get("custos"),
            )
        else:
            resultado = executar_backtest_em_base(
                base,
                estrategia_id=job["estrategia"],
                parametros=job.get("parametros") or {},
                capital=float(job.get("capital") or 100_000.0),
                custos=job.get("custos"),
            )

        resultado["ativos_quarentena"] = sorted(quarentena)
        fim_iso = datetime.now(timezone.utc).isoformat()
        _atualizar_execucao(
            exec_id,
            {
                "status": "concluida",
                "progresso": 1.0,
                "resultado": resultado,
                "erro": None,
                "concluida_em": fim_iso,
            },
        )
        return obter_execucao(exec_id)
    except Exception as e:
        logger.exception("Execução %s falhou: %s", exec_id, e)
        fim_iso = datetime.now(timezone.utc).isoformat()
        _atualizar_execucao(
            exec_id,
            {
                "status": "falhou",
                "erro": str(e),
                "concluida_em": fim_iso,
            },
        )
        return obter_execucao(exec_id)


def processar_execucao_por_id(exec_id: str, data_dir: Path | str | None = None) -> dict[str, Any] | None:
    job = _carregar_registro_bruto(exec_id)
    if job is None:
        return None
    return processar_execucao(job, data_dir=data_dir)
