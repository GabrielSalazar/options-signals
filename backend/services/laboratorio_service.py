"""Serviço do Laboratório de Ações: catálogo de 100 estratégias/indicadores, fila, backtest, robustez e triagem.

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

import gc
import json
import logging
import math
import os
import re
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable

import numpy as np
import pandas as pd

from backend.backtest_acoes.catalogo_estrategias import (
    CATALOGO_ESTRATEGIAS,
    CATALOGO_POR_NUMERO,
    instanciar_estrategia,
    listar_catalogo_estrategias,
    parametros_padrao_estrategia,
)
from backend.backtest_acoes.dados.base import Base
from backend.backtest_acoes.leitura import indicadores_extras as ie
from backend.backtest_acoes.leitura import preco_volume as pv
from backend.backtest_acoes.leitura.registro import listar_indicadores as listar_catalogo_indicadores
from backend.backtest_acoes.metricas import resumo
from backend.backtest_acoes.motor import Custos, rodar
from backend.backtest_acoes.triagem import executar_triagem
from backend.backtest_acoes.validacao import estresse, walk_forward
from backend.services import cotacoes_store, eventos_store
from backend.services.supabase_client import get_supabase

logger = logging.getLogger("b3_api")

MAX_FILA_PENDENTES = 20
TIMEOUT_EXECUCAO_SEGUNDOS = 600  # 10 minutos
MAX_DIAS_CALENDARIO_BACKTEST = 366  # janela máxima de 1 ano corrido (~252 pregões)
MAX_PREGOES_BACKTEST = 252
AVISO_RESULTADO_PASSADO = "Resultado passado não garante resultado futuro."

SIMPLIFICACOES_MOTOR = [
    "Apenas posições compradas (sem venda a descoberto e sem alavancagem).",
    "Decisão no fechamento do pregão t e execução na abertura de t+1 (atraso mínimo de 1 pregão).",
    "Proventos creditados em caixa na data ex (simplificação frente à data de pagamento).",
    "Stops verificados contra a mínima diária; em gap de baixa, saída simulada no preço de abertura.",
    "Ações sem negócio por 20 pregões consecutivos são encerradas com deságio de 50%.",
]

_TICKER_RE = re.compile(r"^[A-Z]{4,5}[0-9]{1,2}$")
_FASES_VALIDAS = {"Pronta", "B", "C", "D"}

# Alias para compatibilidade com chamadores existentes
ESTRATEGIAS = CATALOGO_ESTRATEGIAS


class FilaCheiaError(RuntimeError):
    """Lançada quando o limite de execuções pendentes na fila é atingido."""


class ExecucaoNaoEncontradaError(KeyError):
    """Lançada quando uma execução solicitada não existe."""


# Store em memória (fallback quando Supabase não está configurado ou em testes)
_MEM_LOCK = threading.Lock()
_MEM_JOBS: dict[str, dict[str, Any]] = {}
_INLINE_EXECUTOR = ThreadPoolExecutor(max_workers=1, thread_name_prefix="lab-worker")


def _limpar_fila_memoria() -> None:
    """Uso em testes: limpa a fila em memória."""
    with _MEM_LOCK:
        _MEM_JOBS.clear()


def listar_estrategias() -> list[dict[str, Any]]:
    return listar_catalogo_estrategias()


def listar_indicadores() -> list[dict[str, Any]]:
    return listar_catalogo_indicadores()


def _f(v: Any) -> float | None:
    """Converte número para float finito ou None (seguro para JSON)."""
    if v is None:
        return None
    try:
        val = float(v)
    except (TypeError, ValueError):
        return None
    return val if math.isfinite(val) else None


def validar_parametros_triagem(params: dict[str, Any] | None) -> dict[str, Any]:
    """Valida parâmetros da Triagem em lote (Tarefa 12) com erros claros em PT-BR."""
    p = params or {}
    fases_raw = p.get("fases", ["Pronta", "B", "C", "D"])
    if not isinstance(fases_raw, list) or not fases_raw:
        raise ValueError("Parâmetro 'fases' deve ser uma lista não vazia entre: Pronta, B, C, D.")
    fases = [str(f) for f in fases_raw]
    invalidas = sorted(set(fases) - _FASES_VALIDAS)
    if invalidas:
        raise ValueError(f"Fase(s) inválida(s) na triagem: {', '.join(invalidas)}.")

    dias_reserva = int(p.get("dias_reserva", 63))
    if dias_reserva < 60 or dias_reserva > 1008:
        raise ValueError("Parâmetro 'dias_reserva' deve estar entre 60 e 1008 pregões.")

    min_trades = int(p.get("min_trades", 30))
    if min_trades < 5 or min_trades > 200:
        raise ValueError("Parâmetro 'min_trades' deve estar entre 5 e 200.")

    dsr_min = float(p.get("dsr_min", 0.95))
    if not math.isfinite(dsr_min) or dsr_min < 0.5 or dsr_min > 0.999:
        raise ValueError("Parâmetro 'dsr_min' deve estar entre 0,50 e 0,999.")

    correlacao_max = float(p.get("correlacao_max", 0.70))
    if not math.isfinite(correlacao_max) or correlacao_max < 0.2 or correlacao_max > 0.99:
        raise ValueError("Parâmetro 'correlacao_max' deve estar entre 0,20 e 0,99.")

    estrategias_ids = p.get("estrategias_ids")
    if estrategias_ids is not None:
        if not isinstance(estrategias_ids, list) or not estrategias_ids:
            raise ValueError("Parâmetro 'estrategias_ids' deve ser uma lista não vazia.")
        desconhecidas = [sid for sid in estrategias_ids if sid not in CATALOGO_ESTRATEGIAS]
        if desconhecidas:
            raise ValueError(f"Estratégia(s) desconhecida(s) na triagem: {', '.join(desconhecidas[:5])}.")

    return {
        "fases": fases,
        "dias_reserva": dias_reserva,
        "min_trades": min_trades,
        "dsr_min": dsr_min,
        "correlacao_max": correlacao_max,
        "testar_vizinhos": bool(p.get("testar_vizinhos", True)),
        "estrategias_ids": estrategias_ids,
    }


def validar_periodo_backtest(
    inicio: str,
    fim: str,
    ultimo_pregao: str | None = None,
) -> tuple[date, date]:
    """Valida a janela `[inicio, fim]` garantindo limite máximo de 1 ano para trás."""
    d_ini = date.fromisoformat(inicio)
    d_fim = date.fromisoformat(fim)
    if d_fim <= d_ini:
        raise ValueError("A data final deve ser posterior à data inicial.")
    if (d_fim - d_ini).days > MAX_DIAS_CALENDARIO_BACKTEST:
        raise ValueError(
            "O período máximo permitido para o backtest é de 1 ano (366 dias corridos / até ~252 pregões) "
            "para aliviar memória e tráfego de dados."
        )
    if ultimo_pregao:
        d_ult = date.fromisoformat(ultimo_pregao[:10])
        limite_ini = d_ult - timedelta(days=MAX_DIAS_CALENDARIO_BACKTEST)
        if d_ini < limite_ini:
            raise ValueError(
                f"A data inicial ({d_ini.isoformat()}) ultrapassa o limite máximo de 1 ano para trás "
                f"a partir do último pregão disponível ({d_ult.isoformat()}; mínimo: {limite_ini.isoformat()})."
            )
    return d_ini, d_fim


def validar_parametros_backtest_lote(params: dict[str, Any] | None) -> dict[str, Any]:
    """Valida parâmetros do Backtest em Lote (inteiro ou por categorias/famílias)."""
    p = params or {}
    modo = str(p.get("modo", "todas")).strip().lower()
    if modo not in ("todas", "categorias"):
        raise ValueError("Parâmetro 'modo' deve ser 'todas' ou 'categorias'.")

    familias_validas = {s.familia for s in CATALOGO_ESTRATEGIAS.values()}
    familias_raw = p.get("familias")
    familias: list[str] = []
    if modo == "categorias":
        if not isinstance(familias_raw, list) or not familias_raw:
            raise ValueError("Selecione pelo menos uma categoria para executar o backtest por categorias.")
        familias = [str(f).strip() for f in familias_raw if str(f).strip()]
        invalidas = sorted(set(familias) - familias_validas)
        if invalidas:
            raise ValueError(f"Categoria(s) inválida(s): {', '.join(invalidas)}.")
    elif isinstance(familias_raw, list) and familias_raw:
        familias = [str(f).strip() for f in familias_raw if str(f).strip()]

    estrategias_ids = p.get("estrategias_ids")
    if estrategias_ids is not None:
        if not isinstance(estrategias_ids, list) or not estrategias_ids:
            raise ValueError("Parâmetro 'estrategias_ids' deve ser uma lista não vazia.")
        desconhecidas = [sid for sid in estrategias_ids if sid not in CATALOGO_ESTRATEGIAS]
        if desconhecidas:
            raise ValueError(f"Estratégia(s) desconhecida(s): {', '.join(desconhecidas[:5])}.")

    return {
        "modo": modo,
        "familias": familias,
        "estrategias_ids": estrategias_ids,
    }


def validar_parametros_estrategia(estrategia_id: str, params: dict[str, Any] | None) -> dict[str, Any]:
    """Valida e normaliza os parâmetros de uma estratégia com erros claros em PT-BR."""
    if estrategia_id not in CATALOGO_ESTRATEGIAS:
        raise ValueError(f"Estratégia desconhecida: '{estrategia_id}'. Consulte GET /laboratorio/estrategias.")

    spec = CATALOGO_ESTRATEGIAS[estrategia_id]
    if not spec.disponivel:
        raise ValueError(
            f"Estratégia '{spec.nome}' ainda indisponível: {spec.motivo_indisponivel or 'dados externos ausentes'}."
        )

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
    if estrategia_id == "amplitude_mercado_regime" and validados["saida"] >= validados["entrada"]:
        raise ValueError("Em Amplitude de Mercado, a saída deve ser menor que a entrada.")
    if estrategia_id == "troca_regime" and validados["adx_reversao"] >= validados["adx_tendencia"]:
        raise ValueError("Em Troca por Regime, ADX reversão deve ser menor que ADX tendência.")

    return validados


def _instanciar_estrategia(estrategia_id: str, params_validados: dict[str, Any]) -> Callable[[], Any]:
    return lambda: instanciar_estrategia(estrategia_id, params_validados)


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
        "expectativa": _f(m.get("expectativa")),
        "expectativa_brl": _f(m.get("expectativa_brl")),
        "ganho_medio": _f(m.get("ganho_medio")),
        "perda_media": _f(m.get("perda_media")),
        "payoff": _f(m.get("payoff")),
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
    else:
        ind_acoes = ie._serie_indice(base.ajustado["fechamento"]).reindex(pat.index).ffill()
        if ind_acoes.notna().any():
            primeiro_valido = ind_acoes.dropna().iloc[0]
            if primeiro_valido > 0:
                bench_curva = capital * (ind_acoes / primeiro_valido)
                benchmark_nome = "Índice Ações B3"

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
    spec = CATALOGO_ESTRATEGIAS[estrategia_id]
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
        grade_wf = dict(spec.grade_wf) if spec.grade_wf else {"_padrao": [1]}

        def _fabrica_wf(**override):
            combinado = dict(params_ok)
            for k, v in override.items():
                if k != "_padrao":
                    combinado[k] = v
            return instanciar_estrategia(estrategia_id, combinado)

        try:
            fora, escolhas = walk_forward(
                base,
                _fabrica_wf,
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
                    if k == "_padrao":
                        continue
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


def executar_triagem_em_base(
    base: Base,
    parametros: dict[str, Any],
    capital: float = 100_000.0,
    custos: dict[str, Any] | None = None,
    on_progresso: Callable[[float], None] | None = None,
) -> dict[str, Any]:
    p = validar_parametros_triagem(parametros)
    custos_obj = _construir_custos(custos)
    return executar_triagem(
        base,
        estrategias_ids=p["estrategias_ids"],
        fases=tuple(p["fases"]),
        capital=capital,
        custos=custos_obj,
        dias_reserva=p["dias_reserva"],
        min_trades=p["min_trades"],
        dsr_min=p["dsr_min"],
        correlacao_max=p["correlacao_max"],
        testar_vizinhos=p["testar_vizinhos"],
        on_progresso=on_progresso,
    )


def executar_backtest_lote_em_base(
    base: Base,
    parametros: dict[str, Any],
    capital: float = 100_000.0,
    custos: dict[str, Any] | None = None,
    on_progresso: Callable[[float], None] | None = None,
) -> dict[str, Any]:
    """Executa o backtest completo (todas as estratégias ativas ou apenas categorias selecionadas)
    sobre TODAS as ações da B3 na base de uma única vez."""
    if len(base.datas) < 5:
        raise ValueError("Período muito curto para backtest em lote (mínimo de 5 pregões na base).")

    p = validar_parametros_backtest_lote(parametros)
    custos_obj = _construir_custos(custos)

    if p["estrategias_ids"] is not None:
        specs = [
            CATALOGO_ESTRATEGIAS[sid]
            for sid in p["estrategias_ids"]
            if sid in CATALOGO_ESTRATEGIAS and CATALOGO_ESTRATEGIAS[sid].disponivel
        ]
    elif p["modo"] == "categorias":
        fam_set = set(p["familias"])
        specs = [
            CATALOGO_POR_NUMERO[n]
            for n in range(1, 101)
            if CATALOGO_POR_NUMERO[n].disponivel and CATALOGO_POR_NUMERO[n].familia in fam_set
        ]
    else:
        specs = [CATALOGO_POR_NUMERO[n] for n in range(1, 101) if CATALOGO_POR_NUMERO[n].disponivel]

    if not specs:
        raise ValueError("Nenhuma estratégia executável encontrada para as categorias selecionadas.")

    anos = max(len(base.datas) / 252.0, 1e-6)
    cdi_anual_periodo = _f(float((1.0 + base.cdi_diario).prod() ** (1.0 / anos) - 1.0))

    resultados: list[dict[str, Any]] = []
    por_cat: dict[str, dict[str, Any]] = {}
    total_specs = len(specs)

    for idx, spec in enumerate(specs):
        params_padrao = parametros_padrao_estrategia(spec.id)
        try:
            res = rodar(base, instanciar_estrategia(spec.id, params_padrao), capital=capital, custos=custos_obj)
            met = resumo(res, base.cdi_diario, sementes=100)
            ret_total = float(res.patrimonio.iloc[-1] / res.patrimonio.iloc[0] - 1.0)
            met_json = _serializar_metricas(met, retorno_total=ret_total)
            aprovada, motivos_aprov = avaliar_aprovacao_backtest(met_json, min_trades=1)

            ret_anual = met_json["retorno_anual"]
            cdi_anual = met_json["cdi_anual"]
            excesso = _f(ret_anual - cdi_anual) if (ret_anual is not None and cdi_anual is not None) else None
            trades_n = int(met_json["trades"])

            motivos_reprov: list[str] = []
            if not aprovada:
                if trades_n == 0:
                    motivos_reprov.append("Nenhuma operação encerrada no período.")
                if ret_anual is None or cdi_anual is None or ret_anual <= cdi_anual:
                    motivos_reprov.append("Retorno anual líquido ficou abaixo do CDI do período.")
                if met_json["sharpe"] is None or met_json["sharpe"] <= 0:
                    motivos_reprov.append("Sharpe não positivo no período.")

            pos_n, neg_n = 0, 0
            top_ativos: list[dict[str, Any]] = []
            ultimas_ops: list[dict[str, Any]] = []
            if aprovada and not res.trades.empty:
                trades_list = [
                    {
                        "ticker": str(tr.ticker),
                        "entrada": pd.Timestamp(tr.entrada).date().isoformat(),
                        "saida": pd.Timestamp(tr.saida).date().isoformat(),
                        "quantidade": int(tr.quantidade),
                        "preco_medio": round(float(tr.preco_medio), 4),
                        "preco_saida": round(float(tr.preco_saida), 4),
                        "resultado": round(float(tr.resultado), 2),
                        "retorno": _f((tr.preco_saida / tr.preco_medio - 1.0) if tr.preco_medio else None),
                        "motivo": str(tr.motivo),
                    }
                    for tr in res.trades.itertuples(index=False)
                ]
                pos_n, neg_n, top_ativos, ultimas_all = _resumo_operacoes_trades(trades_list)
                ultimas_ops = ultimas_all[:15]

            item = {
                "numero": spec.numero,
                "id": spec.id,
                "nome": spec.nome,
                "familia": spec.familia,
                "fase": spec.fase,
                "parametros": params_padrao,
                "status": "aprovada" if aprovada else "reprovada",
                "amostra_reduzida": trades_n < 30,
                "motivos": motivos_aprov if aprovada else motivos_reprov,
                "retorno_anual": ret_anual,
                "retorno_total": met_json.get("retorno_total"),
                "cdi_anual": cdi_anual,
                "excesso_cdi": excesso,
                "sharpe": met_json["sharpe"],
                "sharpe_ic90": met_json["sharpe_ic90"],
                "drawdown_max": met_json["drawdown_max"],
                "calmar": met_json["calmar"],
                "trades": trades_n,
                "acerto": met_json["acerto"],
                "fator_lucro": met_json["fator_lucro"],
                "expectativa": met_json["expectativa"],
                "expectativa_brl": met_json["expectativa_brl"],
                "ganho_medio": met_json["ganho_medio"],
                "perda_media": met_json["perda_media"],
                "payoff": met_json["payoff"],
                "exposicao_media": met_json["exposicao_media"],
                "custos_totais": met_json["custos_totais"],
                "total_operacoes_positivas": pos_n,
                "total_operacoes_negativas": neg_n,
                "top_ativos": top_ativos,
                "ultimas_operacoes": ultimas_ops,
            }
        except Exception as e:
            item = {
                "numero": spec.numero,
                "id": spec.id,
                "nome": spec.nome,
                "familia": spec.familia,
                "fase": spec.fase,
                "parametros": params_padrao,
                "status": "erro",
                "amostra_reduzida": True,
                "motivos": [f"Erro ao simular estratégia: {e}"],
                "retorno_anual": None,
                "retorno_total": None,
                "cdi_anual": cdi_anual_periodo,
                "excesso_cdi": None,
                "sharpe": None,
                "sharpe_ic90": [None, None],
                "drawdown_max": None,
                "calmar": None,
                "trades": 0,
                "acerto": None,
                "fator_lucro": None,
                "expectativa": None,
                "expectativa_brl": None,
                "ganho_medio": None,
                "perda_media": None,
                "payoff": None,
                "exposicao_media": None,
                "custos_totais": None,
                "total_operacoes_positivas": 0,
                "total_operacoes_negativas": 0,
                "top_ativos": [],
                "ultimas_operacoes": [],
            }

        resultados.append(item)

        cat = por_cat.setdefault(
            spec.familia,
            {
                "familia": spec.familia,
                "executadas": 0,
                "aprovadas": 0,
                "melhor_estrategia": None,
                "melhor_retorno_anual": None,
                "melhor_sharpe": None,
            },
        )
        cat["executadas"] += 1
        if item["status"] == "aprovada":
            cat["aprovadas"] += 1
        ret_i = item["retorno_anual"]
        sh_i = item["sharpe"]
        if ret_i is not None and (cat["melhor_retorno_anual"] is None or ret_i > cat["melhor_retorno_anual"]):
            cat["melhor_retorno_anual"] = ret_i
            cat["melhor_estrategia"] = item["nome"]
        if sh_i is not None and (cat["melhor_sharpe"] is None or sh_i > cat["melhor_sharpe"]):
            cat["melhor_sharpe"] = sh_i

        if on_progresso:
            on_progresso(0.20 + 0.78 * ((idx + 1) / total_specs))

    # Ordena: aprovadas primeiro, depois maior Sharpe, depois maior Retorno anual
    ordem_status = {"aprovada": 0, "reprovada": 1, "erro": 2}
    resultados.sort(
        key=lambda x: (
            ordem_status.get(x["status"], 9),
            -(x["sharpe"] if x["sharpe"] is not None else -999.0),
            -(x["retorno_anual"] if x["retorno_anual"] is not None else -999.0),
        )
    )

    aprovadas_list = [r for r in resultados if r["status"] == "aprovada"]
    sharpes = [r["sharpe"] for r in resultados if r["sharpe"] is not None]
    retornos = [r["retorno_anual"] for r in resultados if r["retorno_anual"] is not None]
    expectativas = [r["expectativa"] for r in resultados if r["expectativa"] is not None]
    melhor_item = max(
        (r for r in resultados if r["retorno_anual"] is not None),
        key=lambda r: float(r["retorno_anual"]),
        default=None,
    )

    resumo_categorias = sorted(
        por_cat.values(),
        key=lambda c: (-c["aprovadas"], -(c["melhor_retorno_anual"] or -999.0)),
    )

    return {
        "tipo": "backtest_lote",
        "modo": p["modo"],
        "familias": p["familias"] if p["modo"] == "categorias" else [c["familia"] for c in resumo_categorias],
        "periodo": {
            "inicio": pd.Timestamp(base.datas[0]).date().isoformat(),
            "fim": pd.Timestamp(base.datas[-1]).date().isoformat(),
            "pregoes": len(base.datas),
        },
        "capital_inicial": float(capital),
        "resumo": {
            "total_acoes_universo": len(base.tickers),
            "executadas": len(resultados),
            "aprovadas": len(aprovadas_list),
            "reprovadas": sum(1 for r in resultados if r["status"] == "reprovada"),
            "erros": sum(1 for r in resultados if r["status"] == "erro"),
            "cdi_anual": cdi_anual_periodo,
            "melhor_retorno_anual": _f(max(retornos)) if retornos else None,
            "melhor_sharpe": _f(max(sharpes)) if sharpes else None,
            "melhor_expectativa": _f(max(expectativas)) if expectativas else None,
            "melhor_estrategia": melhor_item["nome"] if melhor_item else None,
        },
        "resumo_por_categoria": resumo_categorias,
        "resultados": resultados,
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
        "limite_dias_backtest": MAX_DIAS_CALENDARIO_BACKTEST,
        "max_pregoes_backtest": MAX_PREGOES_BACKTEST,
    }


def calcular_snapshot_mercado(data_dir: Path | str | None = None) -> dict[str, Any]:
    """Pré-calcula a leitura do mercado após o fechamento e grava em disco + Supabase."""
    st = cotacoes_store.status_base(data_dir=data_dir)
    if not st["ultimo_pregao"]:
        return {
            "data": None,
            "amplitude_200": None,
            "altas": 0,
            "baixas": 0,
            "estaveis": 0,
            "total_ativos": 0,
            "destaques": [],
        }

    ultimo_dt = date.fromisoformat(st["ultimo_pregao"])
    inicio_dt = ultimo_dt - timedelta(days=430)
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
    if tipo not in ("backtest", "robustez", "triagem", "backtest_lote"):
        raise ValueError(
            "Tipo de execução inválido. Use 'backtest', 'backtest_lote', 'robustez' ou 'triagem'."
        )

    if tipo == "triagem":
        params_ok = validar_parametros_triagem(parametros)
        estrategia_nome = "catalogo_triagem"
    elif tipo == "backtest_lote":
        params_ok = validar_parametros_backtest_lote(parametros)
        estrategia_nome = (
            f"lote:{','.join(params_ok['familias'])[:80]}"
            if params_ok["modo"] == "categorias"
            else "lote:todas"
        )
    else:
        params_ok = validar_parametros_estrategia(estrategia, parametros)
        estrategia_nome = estrategia

    validar_periodo_backtest(inicio, fim)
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
        "estrategia": estrategia_nome,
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
    """Marca como `falhou` execuções presas em `rodando` acima do limite de timeout.

    Com `timeout_segundos <= 0` (boot do modo inline) encerra também as `na_fila`: a fila
    vivia na memória do processo anterior e elas ocupariam o limite para sempre.
    """
    limite = datetime.now(timezone.utc) - timedelta(seconds=timeout_segundos)
    limite_iso = limite.isoformat()
    agora_iso = datetime.now(timezone.utc).isoformat()
    msg_erro = (
        "Execução interrompida por reinício do servidor."
        if timeout_segundos <= 0
        else f"Execução interrompida por exceder o limite de {timeout_segundos // 60} minutos."
    )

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
            total = len(resp.data or [])
            if timeout_segundos <= 0:
                resp_fila = (
                    sb.table("laboratorio_execucoes")
                    .update({"status": "falhou", "erro": msg_erro, "concluida_em": agora_iso})
                    .eq("status", "na_fila")
                    .lt("criada_em", limite_iso)
                    .execute()
                )
                total += len(resp_fila.data or [])
            return total
        except Exception as e:
            logger.warning("Falha ao recuperar execuções travadas no Supabase: %s", e)

    recuperadas = 0
    with _MEM_LOCK:
        for j in _MEM_JOBS.values():
            presa = j["status"] == "rodando" and j.get("iniciada_em") and j["iniciada_em"] < limite_iso
            orfa_na_fila = timeout_segundos <= 0 and j["status"] == "na_fila" and j["criada_em"] < limite_iso
            if presa or orfa_na_fila:
                j["status"] = "falhou"
                j["erro"] = msg_erro
                j["concluida_em"] = agora_iso
                recuperadas += 1
    return recuperadas


def processar_execucao(job: dict[str, Any], data_dir: Path | str | None = None) -> dict[str, Any]:
    """Executa um job já reclamado (backtest, robustez ou triagem) e grava resultado/erro."""
    exec_id = str(job["id"])
    agora_iso = datetime.now(timezone.utc).isoformat()
    if job.get("status") != "rodando":
        _atualizar_execucao(exec_id, {"status": "rodando", "iniciada_em": agora_iso, "progresso": 0.1})

    try:
        st_atual = cotacoes_store.status_base(data_dir=data_dir)
        validar_periodo_backtest(
            job["inicio"],
            job["fim"],
            ultimo_pregao=st_atual.get("ultimo_pregao"),
        )
        eventos = eventos_store.carregar_eventos(data_dir=data_dir)
        params_job = job.get("parametros") or {}
        preservar: set[str] = set()
        if isinstance(params_job, dict) and params_job.get("ticker"):
            preservar.add(str(params_job["ticker"]).upper())

        base = cotacoes_store.carregar_base(
            inicio=job["inicio"],
            fim=job["fim"],
            eventos=eventos,
            data_dir=data_dir,
            financeiro_pico_min=1_000_000.0,
            tickers_preservar=preservar,
        )
        quarentena = eventos_store.tickers_em_quarentena(base)
        if quarentena:
            base.remover_tickers(quarentena)
            gc.collect()

        _atualizar_execucao(exec_id, {"progresso": 0.2})

        if job["tipo"] == "triagem":
            ultimo_prog = {"v": 0.2}

            def _on_prog(p_val: float) -> None:
                if p_val - ultimo_prog["v"] >= 0.08:
                    ultimo_prog["v"] = p_val
                    _atualizar_execucao(exec_id, {"progresso": round(float(p_val), 2)})

            resultado = executar_triagem_em_base(
                base,
                parametros=job.get("parametros") or {},
                capital=float(job.get("capital") or 100_000.0),
                custos=job.get("custos"),
                on_progresso=_on_prog,
            )
        elif job["tipo"] == "backtest_lote":
            ultimo_prog = {"v": 0.2}

            def _on_prog_lote(p_val: float) -> None:
                if p_val - ultimo_prog["v"] >= 0.08:
                    ultimo_prog["v"] = p_val
                    _atualizar_execucao(exec_id, {"progresso": round(float(p_val), 2)})

            resultado = executar_backtest_lote_em_base(
                base,
                parametros=job.get("parametros") or {},
                capital=float(job.get("capital") or 100_000.0),
                custos=job.get("custos"),
                on_progresso=_on_prog_lote,
            )
        elif job["tipo"] == "robustez":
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
    finally:
        gc.collect()


def processar_execucao_por_id(exec_id: str, data_dir: Path | str | None = None) -> dict[str, Any] | None:
    job = _carregar_registro_bruto(exec_id)
    if job is None:
        return None
    return processar_execucao(job, data_dir=data_dir)


# ---------------------------------------------------------------------------
# Operações aprovadas (estratégias e trades que passaram no backtest/robustez/triagem)
# ---------------------------------------------------------------------------

_PRIORIDADE_ORIGEM = {"triagem": 0, "robustez": 1, "backtest": 2}
_ORIGENS_VALIDAS = frozenset(_PRIORIDADE_ORIGEM.keys())


def _carregar_execucoes_concluidas(limite_bruto: int = 150) -> list[dict[str, Any]]:
    """Carrega execuções concluídas mais recentes do Supabase com fallback para fila em memória."""
    sb = get_supabase()
    if sb is not None:
        try:
            resp = (
                sb.table("laboratorio_execucoes")
                .select(
                    "id,tipo,estrategia,parametros,inicio,fim,capital,custos,status,resultado,criada_em,concluida_em"
                )
                .eq("status", "concluida")
                .order("concluida_em", desc=True)
                .limit(limite_bruto)
                .execute()
            )
            if resp.data is not None:
                return list(resp.data)
        except Exception as e:
            logger.warning("Falha ao listar execuções concluídas no Supabase: %s", e)

    with _MEM_LOCK:
        concluidas = [dict(j) for j in _MEM_JOBS.values() if j.get("status") == "concluida"]
    concluidas.sort(
        key=lambda x: str(x.get("concluida_em") or x.get("criada_em") or ""),
        reverse=True,
    )
    return concluidas[:limite_bruto]


def _resumo_operacoes_trades(trades: list[dict[str, Any]] | None) -> tuple[int, int, list[dict[str, Any]], list[dict[str, Any]]]:
    """Calcula vencedoras/perdedoras, top 5 ativos por resultado e até 25 operações mais recentes."""
    if not trades:
        return 0, 0, [], []
    positivas = 0
    negativas = 0
    por_ticker: dict[str, dict[str, Any]] = {}
    for tr in trades:
        res_brl = _f(tr.get("resultado")) or 0.0
        if res_brl > 0:
            positivas += 1
        elif res_brl < 0:
            negativas += 1
        tk = str(tr.get("ticker") or "")
        if tk:
            acc = por_ticker.setdefault(tk, {"ticker": tk, "trades": 0, "vencedores": 0, "resultado_total": 0.0})
            acc["trades"] += 1
            if res_brl > 0:
                acc["vencedores"] += 1
            acc["resultado_total"] += res_brl

    top_ativos = sorted(por_ticker.values(), key=lambda x: x["resultado_total"], reverse=True)[:5]
    top_ativos_fmt = [
        {
            "ticker": a["ticker"],
            "trades": int(a["trades"]),
            "acerto": _f(a["vencedores"] / a["trades"]) if a["trades"] > 0 else None,
            "resultado_total": _f(a["resultado_total"]),
        }
        for a in top_ativos
    ]
    ultimas = list(reversed(trades[-25:]))
    return positivas, negativas, top_ativos_fmt, ultimas


def _meta_estrategia(estrategia_id: str, fallback_nome: str | None = None) -> dict[str, Any]:
    spec = CATALOGO_ESTRATEGIAS.get(estrategia_id)
    if spec is not None:
        return {
            "numero": int(spec.numero),
            "nome": spec.nome,
            "familia": spec.familia,
            "fase": spec.fase,
        }
    return {
        "numero": 0,
        "nome": fallback_nome or estrategia_id,
        "familia": "Outros",
        "fase": "Pronta",
    }


def avaliar_aprovacao_backtest(
    metricas: dict[str, Any] | None,
    min_trades: int = 1,
) -> tuple[bool, list[str]]:
    """Regra objetiva de aprovação no backtest: >= min_trades, retorno anual > CDI anual e Sharpe > 0."""
    if not isinstance(metricas, dict):
        return False, []
    trades = int(metricas.get("trades") or 0)
    ret_anual = _f(metricas.get("retorno_anual"))
    cdi_anual = _f(metricas.get("cdi_anual"))
    sharpe = _f(metricas.get("sharpe"))

    if trades < min_trades:
        return False, []
    if ret_anual is None or cdi_anual is None or ret_anual <= cdi_anual:
        return False, []
    if sharpe is None or sharpe <= 0.0:
        return False, []

    excesso_pp = (ret_anual - cdi_anual) * 100.0
    motivos = [
        f"Retorno anual ({ret_anual * 100:.1f}% a.a.) superou o CDI ({cdi_anual * 100:.1f}% a.a.) em +{excesso_pp:.1f} pp líquido de custos.",
        f"Sharpe positivo ({sharpe:.2f}) em {trades} operação(ões) encerrada(s).",
    ]
    if trades < 30:
        motivos.append(
            f"Amostra reduzida ({trades} operações < 30): recomenda-se validar na aba Robustez."
        )
    return True, motivos


def listar_aprovadas(
    origem: str | None = None,
    min_trades: int = 1,
    limite: int = 100,
) -> dict[str, Any]:
    """Consolida todas as estratégias e operações que passaram nos testes do Laboratório.

    Três níveis objetivos de rigor (sempre com métricas percentuais em fração decimal):
    1. `triagem`: aprovadas na reserva fora da amostra (DSR + 2x custos + vizinhos + correlação).
    2. `robustez`: veredicto objetivo `Resistiu` (trades >= 30, IC 90% Sharpe > 0, custos 2x >= CDI).
    3. `backtest`: `trades >= min_trades`, `retorno_anual > cdi_anual` e `sharpe > 0`.
    """
    if origem is not None and origem not in _ORIGENS_VALIDAS:
        raise ValueError("Origem inválida. Use 'triagem', 'robustez' ou 'backtest'.")

    execucoes = _carregar_execucoes_concluidas(limite_bruto=max(limite * 2, 150))
    itens_brutos: list[dict[str, Any]] = []
    vistos: set[tuple[str, str, str, str, str]] = set()

    for row in execucoes:
        tipo = str(row.get("tipo") or "")
        resultado = row.get("resultado")
        if not isinstance(resultado, dict):
            continue
        exec_id = str(row.get("id") or "")
        inicio = str(row.get("inicio") or "")
        fim = str(row.get("fim") or "")
        capital = _f(row.get("capital")) or 100_000.0
        concluida_em = row.get("concluida_em") or row.get("criada_em")

        if tipo == "triagem":
            placar = resultado.get("placar") or []
            refs = resultado.get("referencias") or {}
            cdi_sel = _f(refs.get("cdi_anual_selecao"))
            for p_item in placar:
                if not isinstance(p_item, dict) or p_item.get("status") != "aprovada":
                    continue
                trades = int(p_item.get("trades") or 0)
                if trades < min_trades:
                    continue
                est_id = str(p_item.get("id") or "")
                chave = ("triagem", est_id, "{}", inicio, fim)
                if chave in vistos:
                    continue
                vistos.add(chave)

                meta = _meta_estrategia(est_id, p_item.get("nome"))
                ret_anual = _f(p_item.get("retorno_anual"))
                excesso = _f(ret_anual - cdi_sel) if (ret_anual is not None and cdi_sel is not None) else None
                reserva = p_item.get("reserva") if isinstance(p_item.get("reserva"), dict) else None
                res_ret = _f(reserva.get("retorno_anual")) if reserva else None
                res_sh = _f(reserva.get("sharpe")) if reserva else None
                ic = p_item.get("sharpe_ic90") or [None, None]
                motivos = [
                    "Aprovada no protocolo anti-overfitting (DSR + custos em dobro + vizinhos + reserva fora da amostra)."
                ]
                if res_ret is not None:
                    motivos.append(
                        f"Na reserva intocada entregou {res_ret * 100:.1f}% a.a. (Sharpe {res_sh:.2f})."
                        if res_sh is not None
                        else f"Na reserva intocada entregou {res_ret * 100:.1f}% a.a."
                    )

                itens_brutos.append(
                    {
                        "id": f"{exec_id}:{est_id}",
                        "execucao_id": exec_id,
                        "origem": "triagem",
                        "nivel_rigor": "Triagem (Reserva)",
                        "estrategia_id": est_id,
                        "numero": meta["numero"],
                        "nome": meta["nome"],
                        "familia": meta["familia"],
                        "fase": meta["fase"],
                        "parametros": {},
                        "inicio": inicio,
                        "fim": fim,
                        "capital": capital,
                        "concluida_em": concluida_em,
                        "amostra_reduzida": trades < 30,
                        "motivos_aprovacao": motivos,
                        "metricas": {
                            "retorno_anual": ret_anual,
                            "retorno_total": None,
                            "cdi_anual": cdi_sel,
                            "excesso_cdi": excesso,
                            "sharpe": _f(p_item.get("sharpe")),
                            "sharpe_ic90": [_f(ic[0]) if len(ic) > 0 else None, _f(ic[1]) if len(ic) > 1 else None],
                            "drawdown_max": _f(p_item.get("drawdown_max")),
                            "calmar": None,
                            "trades": trades,
                            "acerto": _f(p_item.get("acerto")),
                            "fator_lucro": None,
                            "expectativa": None,
                            "expectativa_brl": None,
                            "payoff": None,
                            "dsr": _f(p_item.get("dsr")),
                            "retorno_custos_dobro": _f(p_item.get("retorno_custos_dobro")),
                            "reserva_retorno_anual": res_ret,
                            "reserva_sharpe": res_sh,
                        },
                        "total_operacoes_positivas": 0,
                        "total_operacoes_negativas": 0,
                        "top_ativos": [],
                        "ultimas_operacoes": [],
                    }
                )

        elif tipo == "robustez":
            veredicto = resultado.get("veredicto") or {}
            if veredicto.get("status") != "Resistiu":
                continue
            met = resultado.get("metricas_base") or {}
            trades = int(met.get("trades") or 0)
            if trades < min_trades:
                continue
            est_id = str(row.get("estrategia") or resultado.get("estrategia") or "")
            params = row.get("parametros") if isinstance(row.get("parametros"), dict) else {}
            chave = ("robustez", est_id, json.dumps(params, sort_keys=True, default=str), inicio, fim)
            if chave in vistos:
                continue
            vistos.add(chave)

            meta = _meta_estrategia(est_id)
            ret_anual = _f(met.get("retorno_anual"))
            cdi_anual = _f(met.get("cdi_anual"))
            excesso = _f(ret_anual - cdi_anual) if (ret_anual is not None and cdi_anual is not None) else None
            ret_dobro = None
            for cen in resultado.get("estresse") or []:
                if isinstance(cen, dict) and str(cen.get("cenario", "")).lower() == "custos em dobro":
                    ret_dobro = _f(cen.get("retorno_anual"))
                    break
            ic = met.get("sharpe_ic90") or [None, None]
            wf = resultado.get("walk_forward") if isinstance(resultado.get("walk_forward"), dict) else None
            wf_oos = wf.get("metricas_fora_amostra") if isinstance(wf, dict) else None

            itens_brutos.append(
                {
                    "id": f"{exec_id}:{est_id}",
                    "execucao_id": exec_id,
                    "origem": "robustez",
                    "nivel_rigor": "Robustez (Resistiu)",
                    "estrategia_id": est_id,
                    "numero": meta["numero"],
                    "nome": meta["nome"],
                    "familia": meta["familia"],
                    "fase": meta["fase"],
                    "parametros": params,
                    "inicio": inicio,
                    "fim": fim,
                    "capital": capital,
                    "concluida_em": concluida_em,
                    "amostra_reduzida": trades < 30,
                    "motivos_aprovacao": list(veredicto.get("motivos") or ["Veredicto objetivo: Resistiu."]),
                    "metricas": {
                        "retorno_anual": ret_anual,
                        "retorno_total": _f(met.get("retorno_total")),
                        "cdi_anual": cdi_anual,
                        "excesso_cdi": excesso,
                        "sharpe": _f(met.get("sharpe")),
                        "sharpe_ic90": [_f(ic[0]) if len(ic) > 0 else None, _f(ic[1]) if len(ic) > 1 else None],
                        "drawdown_max": _f(met.get("drawdown_max")),
                        "calmar": _f(met.get("calmar")),
                        "trades": trades,
                        "acerto": _f(met.get("acerto")),
                        "fator_lucro": _f(met.get("fator_lucro")),
                        "expectativa": _f(met.get("expectativa")),
                        "expectativa_brl": _f(met.get("expectativa_brl")),
                        "payoff": _f(met.get("payoff")),
                        "dsr": None,
                        "retorno_custos_dobro": ret_dobro,
                        "reserva_retorno_anual": _f(wf_oos.get("retorno_anual")) if isinstance(wf_oos, dict) else None,
                        "reserva_sharpe": _f(wf_oos.get("sharpe")) if isinstance(wf_oos, dict) else None,
                    },
                    "total_operacoes_positivas": 0,
                    "total_operacoes_negativas": 0,
                    "top_ativos": [],
                    "ultimas_operacoes": [],
                }
            )

        elif tipo == "backtest_lote":
            itens_lote = resultado.get("resultados") or []
            for r_item in itens_lote:
                if not isinstance(r_item, dict) or r_item.get("status") != "aprovada":
                    continue
                trades_n = int(r_item.get("trades") or 0)
                if trades_n < min_trades:
                    continue
                est_id = str(r_item.get("id") or "")
                params_it = r_item.get("parametros") if isinstance(r_item.get("parametros"), dict) else {}
                chave = ("backtest", est_id, json.dumps(params_it, sort_keys=True, default=str), inicio, fim)
                if chave in vistos:
                    continue
                vistos.add(chave)

                meta = _meta_estrategia(est_id, r_item.get("nome"))
                ic = r_item.get("sharpe_ic90") or [None, None]
                itens_brutos.append(
                    {
                        "id": f"{exec_id}:{est_id}",
                        "execucao_id": exec_id,
                        "origem": "backtest",
                        "nivel_rigor": "Backtest em Lote (> CDI)",
                        "estrategia_id": est_id,
                        "numero": meta["numero"],
                        "nome": meta["nome"],
                        "familia": meta["familia"],
                        "fase": meta["fase"],
                        "parametros": params_it,
                        "inicio": inicio,
                        "fim": fim,
                        "capital": capital,
                        "concluida_em": concluida_em,
                        "amostra_reduzida": trades_n < 30,
                        "motivos_aprovacao": list(r_item.get("motivos") or ["Aprovada no backtest em lote."]),
                        "metricas": {
                            "retorno_anual": _f(r_item.get("retorno_anual")),
                            "retorno_total": _f(r_item.get("retorno_total")),
                            "cdi_anual": _f(r_item.get("cdi_anual")),
                            "excesso_cdi": _f(r_item.get("excesso_cdi")),
                            "sharpe": _f(r_item.get("sharpe")),
                            "sharpe_ic90": [_f(ic[0]) if len(ic) > 0 else None, _f(ic[1]) if len(ic) > 1 else None],
                            "drawdown_max": _f(r_item.get("drawdown_max")),
                            "calmar": _f(r_item.get("calmar")),
                            "trades": trades_n,
                            "acerto": _f(r_item.get("acerto")),
                            "fator_lucro": _f(r_item.get("fator_lucro")),
                            "expectativa": _f(r_item.get("expectativa")),
                            "expectativa_brl": _f(r_item.get("expectativa_brl")),
                            "payoff": _f(r_item.get("payoff")),
                            "dsr": None,
                            "retorno_custos_dobro": None,
                            "reserva_retorno_anual": None,
                            "reserva_sharpe": None,
                        },
                        "total_operacoes_positivas": int(r_item.get("total_operacoes_positivas") or 0),
                        "total_operacoes_negativas": int(r_item.get("total_operacoes_negativas") or 0),
                        "top_ativos": list(r_item.get("top_ativos") or []),
                        "ultimas_operacoes": list(r_item.get("ultimas_operacoes") or []),
                    }
                )

        elif tipo == "backtest":
            met = resultado.get("metricas") or {}
            aprovada, motivos = avaliar_aprovacao_backtest(met, min_trades=min_trades)
            if not aprovada:
                continue
            est_id = str(row.get("estrategia") or resultado.get("estrategia") or "")
            params = row.get("parametros") if isinstance(row.get("parametros"), dict) else {}
            chave = ("backtest", est_id, json.dumps(params, sort_keys=True, default=str), inicio, fim)
            if chave in vistos:
                continue
            vistos.add(chave)

            meta = _meta_estrategia(est_id)
            trades_list = resultado.get("trades") if isinstance(resultado.get("trades"), list) else []
            pos_n, neg_n, top_ativos, ultimas = _resumo_operacoes_trades(trades_list)
            ret_anual = _f(met.get("retorno_anual"))
            cdi_anual = _f(met.get("cdi_anual"))
            excesso = _f(ret_anual - cdi_anual) if (ret_anual is not None and cdi_anual is not None) else None
            ic = met.get("sharpe_ic90") or [None, None]
            trades_n = int(met.get("trades") or 0)
            exp_pct = _f(met.get("expectativa"))
            exp_brl = _f(met.get("expectativa_brl"))
            if exp_pct is None and trades_list:
                num, den = 0.0, 0.0
                for tr in trades_list:
                    res_v = _f(tr.get("resultado"))
                    pm_v = _f(tr.get("preco_medio"))
                    qtd_v = _f(tr.get("quantidade"))
                    if res_v is not None and pm_v is not None and qtd_v is not None and pm_v * qtd_v > 0:
                        num += res_v
                        den += pm_v * qtd_v
                if den > 0:
                    exp_pct = _f(num / den)
            if exp_brl is None and trades_list:
                res_vals = [_f(t.get("resultado")) for t in trades_list]
                res_ok = [v for v in res_vals if v is not None]
                if res_ok:
                    exp_brl = _f(sum(res_ok) / len(res_ok))

            itens_brutos.append(
                {
                    "id": f"{exec_id}:{est_id}",
                    "execucao_id": exec_id,
                    "origem": "backtest",
                    "nivel_rigor": "Backtest (> CDI)",
                    "estrategia_id": est_id,
                    "numero": meta["numero"],
                    "nome": meta["nome"],
                    "familia": meta["familia"],
                    "fase": meta["fase"],
                    "parametros": params,
                    "inicio": inicio,
                    "fim": fim,
                    "capital": capital,
                    "concluida_em": concluida_em,
                    "amostra_reduzida": trades_n < 30,
                    "motivos_aprovacao": motivos,
                    "metricas": {
                        "retorno_anual": ret_anual,
                        "retorno_total": _f(met.get("retorno_total")),
                        "cdi_anual": cdi_anual,
                        "excesso_cdi": excesso,
                        "sharpe": _f(met.get("sharpe")),
                        "sharpe_ic90": [_f(ic[0]) if len(ic) > 0 else None, _f(ic[1]) if len(ic) > 1 else None],
                        "drawdown_max": _f(met.get("drawdown_max")),
                        "calmar": _f(met.get("calmar")),
                        "trades": trades_n,
                        "acerto": _f(met.get("acerto")),
                        "fator_lucro": _f(met.get("fator_lucro")),
                        "expectativa": exp_pct,
                        "expectativa_brl": exp_brl,
                        "payoff": _f(met.get("payoff")),
                        "dsr": None,
                        "retorno_custos_dobro": None,
                        "reserva_retorno_anual": None,
                        "reserva_sharpe": None,
                    },
                    "total_operacoes_positivas": pos_n,
                    "total_operacoes_negativas": neg_n,
                    "top_ativos": top_ativos,
                    "ultimas_operacoes": ultimas,
                }
            )

    if origem is not None:
        itens_filtrados = [i for i in itens_brutos if i["origem"] == origem]
    else:
        itens_filtrados = itens_brutos

    itens_filtrados.sort(
        key=lambda x: (
            _PRIORIDADE_ORIGEM.get(x["origem"], 99),
            -(x["metricas"]["sharpe"] if x["metricas"]["sharpe"] is not None else -999.0),
            -(x["metricas"]["retorno_anual"] if x["metricas"]["retorno_anual"] is not None else -999.0),
        )
    )
    itens_finais = itens_filtrados[:limite]

    sharpes = [i["metricas"]["sharpe"] for i in itens_finais if i["metricas"]["sharpe"] is not None]
    retornos = [i["metricas"]["retorno_anual"] for i in itens_finais if i["metricas"]["retorno_anual"] is not None]
    expectativas = [
        i["metricas"]["expectativa"]
        for i in itens_finais
        if i["metricas"].get("expectativa") is not None
    ]

    return {
        "resumo": {
            "total_execucoes_concluidas": len(execucoes),
            "total_aprovadas": len(itens_finais),
            "por_triagem": sum(1 for i in itens_finais if i["origem"] == "triagem"),
            "por_robustez": sum(1 for i in itens_finais if i["origem"] == "robustez"),
            "por_backtest": sum(1 for i in itens_finais if i["origem"] == "backtest"),
            "estrategias_unicas": len({i["estrategia_id"] for i in itens_finais}),
            "melhor_sharpe": _f(max(sharpes)) if sharpes else None,
            "melhor_retorno_anual": _f(max(retornos)) if retornos else None,
            "melhor_expectativa": _f(max(expectativas)) if expectativas else None,
        },
        "criterios": {
            "triagem": "Aprovada na janela de reserva fora da amostra após DSR, custos em dobro, estabilidade de vizinhos e filtro de correlação.",
            "robustez": "Veredicto objetivo 'Resistiu' (≥ 30 operações, IC 90% do Sharpe > 0 e custos em dobro ≥ CDI).",
            "backtest": f"Retorno anual > CDI anual (líquido de custos B3 e slippage), Sharpe > 0 e ≥ {min_trades} operação(ões).",
        },
        "itens": itens_finais,
        "aviso": "Resultado passado não garante resultado futuro.",
    }
