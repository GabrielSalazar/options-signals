"""Protocolo anti-overfitting de Triagem das 100 estratégias (Tarefa 12 do plano).

Regras implementadas:
1. Separa os últimos `dias_reserva` pregões (padrão: 504 ≈ 2 anos) como reserva intocada.
2. Executa todas as estratégias selecionadas sobre os mesmos universo, custos e janela de seleção.
3. Compara cada estratégia com Entradas Aleatórias (#4), CDI e BOVA11.
4. Aplica correção por múltiplas tentativas: Deflated Sharpe Ratio (Bailey & López de Prado, 2014),
   contabilizando também variações de parâmetro avaliadas.
5. Exige na janela de seleção:
   - pelo menos `min_trades` operações (padrão 30);
   - retorno anual com custos em dobro acima do CDI anual;
   - IC 90% do Sharpe acima de zero;
   - DSR >= `dsr_min` (padrão 0,95);
   - estabilidade com parâmetros vizinhos (±20%).
6. Agrupa sobreviventes correlacionadas (correlação de retornos > 0,70) e mantém apenas 1 por grupo.
7. Avalia as finalistas UMA ÚNICA VEZ na janela de reserva. Reprovou, sai.
8. Publica o placar completo (aprovadas e reprovadas com motivos explícitos).
"""
from __future__ import annotations

import gc
import math
from typing import Any, Callable

import numpy as np
import pandas as pd
from scipy.stats import kurtosis, norm, skew

from backend.backtest_acoes.catalogo_estrategias import (
    CATALOGO_ESTRATEGIAS,
    CATALOGO_POR_NUMERO,
    CatalogoEstrategiaSpec,
    instanciar_estrategia,
    parametros_padrao_estrategia,
)
from backend.backtest_acoes.dados.base import Base
from backend.backtest_acoes.metricas import resumo
from backend.backtest_acoes.motor import Custos, Resultado, rodar

_EULER_MASCHERONI = 0.5772156649015329


def _f(v: Any) -> float | None:
    if v is None:
        return None
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return x if math.isfinite(x) else None


def deflated_sharpe_ratio(
    retornos_excesso_diarios: np.ndarray,
    n_tentativas: int,
    var_sharpe_diario: float | None = None,
) -> tuple[float, float]:
    """Calcula `(dsr, sr0_anual)` segundo Bailey & López de Prado (2014).

    - `dsr` em [0, 1]: probabilidade de o Sharpe observado superar o máximo esperado por acaso
      após `n_tentativas` testes independentes.
    - `sr0_anual`: limiar mínimo de Sharpe anualizado esperado sob hipótese nula.
    """
    x = np.asarray(retornos_excesso_diarios, dtype=float)
    x = x[np.isfinite(x)]
    t_obs = len(x)
    if t_obs < 10:
        return 0.0, 0.0

    sd = float(np.std(x, ddof=1))
    if sd <= 1e-12:
        return 0.0, 0.0
    sr_d = float(np.mean(x) / sd)

    n_trials = max(1, int(n_tentativas))
    if n_trials <= 1:
        sr0_d = 0.0
    else:
        p1 = max(1e-12, min(1.0 - 1e-12, 1.0 - 1.0 / n_trials))
        p2 = max(1e-12, min(1.0 - 1e-12, 1.0 - 1.0 / (n_trials * math.e)))
        z_max = (1.0 - _EULER_MASCHERONI) * float(norm.ppf(p1)) + _EULER_MASCHERONI * float(norm.ppf(p2))
        var_base = float(var_sharpe_diario) if (var_sharpe_diario is not None and var_sharpe_diario > 0) else (1.0 / t_obs)
        var_eff = max(var_base, 1.0 / max(t_obs, 252))
        sr0_d = math.sqrt(var_eff) * z_max

    g3 = float(skew(x, bias=False)) if t_obs >= 3 else 0.0
    g4 = float(kurtosis(x, fisher=False, bias=False)) if t_obs >= 4 else 3.0
    if not math.isfinite(g3):
        g3 = 0.0
    if not math.isfinite(g4):
        g4 = 3.0

    num_var = 1.0 - g3 * sr_d + ((g4 - 1.0) / 4.0) * (sr_d**2)
    se_d = math.sqrt(max(num_var, 1e-6) / max(t_obs - 1, 1))
    z_stat = (sr_d - sr0_d) / se_d
    dsr = float(norm.cdf(z_stat))
    return dsr, float(sr0_d * math.sqrt(252.0))


def _cortar_intervalo_base(base: Base, inicio: pd.Timestamp, fim: pd.Timestamp) -> Base:
    return Base(
        {c: t.loc[inicio:fim].copy() for c, t in base.bruto.items()},
        base.eventos[(base.eventos["data_ex"] >= inicio) & (base.eventos["data_ex"] <= fim)].copy(),
        base.cdi_diario.loc[inicio:fim].copy(),
        {k: v.loc[inicio:fim].copy() for k, v in base.leituras.items()},
    )


def _metricas_na_janela(res: Resultado, cdi_diario: pd.Series, inicio_janela: pd.Timestamp) -> dict[str, Any]:
    """Recorta o resultado a partir de `inicio_janela` para avaliar holdout sem perder warm-up."""
    pat = res.patrimonio.loc[inicio_janela:]
    if len(pat) < 5:
        return resumo(res, cdi_diario, sementes=100)
    trades_w = res.trades[res.trades["saida"] >= inicio_janela].copy() if not res.trades.empty else res.trades
    ordens_w = res.ordens[res.ordens["data"] >= inicio_janela].copy() if not res.ordens.empty else res.ordens
    exp_w = res.exposicao.loc[inicio_janela:]
    res_recorte = Resultado(pat, trades_w, ordens_w, exp_w, {})
    return resumo(res_recorte, cdi_diario.loc[inicio_janela:], sementes=200)


def _parametros_vizinhos(spec: CatalogoEstrategiaSpec, base_params: dict[str, Any]) -> list[dict[str, Any]]:
    """Gera até 2 variações vizinhas (±20%) do primeiro parâmetro numérico calibrável."""
    for p in spec.parametros:
        if p.nome in ("semente", "max_posicoes", "ticker"):
            continue
        if p.tipo not in ("int", "float") or p.min is None or p.max is None:
            continue
        atual = base_params.get(p.nome, p.padrao)
        vizinhos: list[dict[str, Any]] = []
        for fator in (0.8, 1.2):
            novo = atual * fator
            if p.tipo == "int":
                novo = int(round(novo))
                if novo == int(atual):
                    novo = int(atual) + (1 if fator > 1 else -1)
                novo = max(int(p.min), min(int(p.max), novo))
            else:
                novo = round(max(float(p.min), min(float(p.max), float(novo))), 4)
            if novo != atual:
                copia = dict(base_params)
                copia[p.nome] = novo
                vizinhos.append(copia)
        if vizinhos:
            return vizinhos
    return []


def agrupar_correlacionadas(
    candidatas_ordenadas: list[str],
    retornos_por_id: dict[str, pd.Series],
    correlacao_max: float = 0.70,
) -> tuple[list[str], dict[str, int], dict[str, str]]:
    """Agrupa estratégias com correlação > `correlacao_max` e mantém 1 representante por grupo.

    Retorna `(representantes, cluster_por_id, lider_do_cluster_por_id)`.
    """
    representantes: list[str] = []
    cluster_por_id: dict[str, int] = {}
    lider_por_id: dict[str, str] = {}

    for sid in candidatas_ordenadas:
        r_atual = retornos_por_id.get(sid)
        grupo_encontrado: int | None = None
        lider_encontrado: str | None = None

        if r_atual is not None:
            for idx_g, rep in enumerate(representantes, start=1):
                r_rep = retornos_por_id.get(rep)
                if r_rep is None:
                    continue
                alinhado = pd.concat([r_atual, r_rep], axis=1).dropna()
                if len(alinhado) >= 20:
                    c = float(alinhado.iloc[:, 0].corr(alinhado.iloc[:, 1]))
                    if math.isfinite(c) and c > correlacao_max:
                        grupo_encontrado = idx_g
                        lider_encontrado = rep
                        break

        if grupo_encontrado is None:
            novo_g = len(representantes) + 1
            representantes.append(sid)
            cluster_por_id[sid] = novo_g
            lider_por_id[sid] = sid
        else:
            cluster_por_id[sid] = grupo_encontrado
            lider_por_id[sid] = lider_encontrado or sid

    return representantes, cluster_por_id, lider_por_id


def executar_triagem(
    base: Base,
    *,
    estrategias_ids: list[str] | None = None,
    fases: tuple[str, ...] = ("Pronta", "B", "C", "D"),
    capital: float = 100_000.0,
    custos: Custos = Custos(),
    dias_reserva: int = 504,
    min_trades: int = 30,
    dsr_min: float = 0.95,
    correlacao_max: float = 0.70,
    testar_vizinhos: bool = True,
    on_progresso: Callable[[float], None] | None = None,
) -> dict[str, Any]:
    """Executa o protocolo completo de Triagem (Tarefa 12) e devolve placar JSON-safe."""
    n_total = len(base.datas)
    if n_total < 180:
        raise ValueError("Histórico muito curto para Triagem com reserva fora da amostra (mínimo: 180 pregões).")

    # 1. Separação estrita entre janela de seleção e janela de reserva (holdout)
    if n_total >= dias_reserva + 260:
        n_reserva = dias_reserva
    else:
        n_reserva = max(60, int(n_total * 0.30))
    idx_corte = n_total - n_reserva
    data_fim_selecao = base.datas[idx_corte - 1]
    data_inicio_reserva = base.datas[idx_corte]

    base_sel = base.cortar(data_fim_selecao)
    idx_warm = max(0, idx_corte - 260)

    # Seleciona lista de estratégias a avaliar
    if estrategias_ids is not None:
        specs = [CATALOGO_ESTRATEGIAS[sid] for sid in estrategias_ids if sid in CATALOGO_ESTRATEGIAS]
    else:
        fases_set = set(fases)
        specs = [CATALOGO_POR_NUMERO[n] for n in range(1, 101) if CATALOGO_POR_NUMERO[n].fase in fases_set]

    disponiveis = [s for s in specs if s.disponivel]
    indisponiveis = [s for s in specs if not s.disponivel]

    # 2. Benchmarks na janela de seleção: CDI, BOVA11 e Entradas Aleatórias (#4)
    cdi_sel = base_sel.cdi_diario
    anos_sel = max(len(cdi_sel) / 252.0, 1e-6)
    cdi_anual_sel = float((1.0 + cdi_sel).prod() ** (1.0 / anos_sel) - 1.0)

    bova_anual_sel: float | None = None
    if "BOVA11" in base_sel.tickers:
        bova = base_sel.ajustado["fechamento"]["BOVA11"].dropna()
        if len(bova) >= 20 and bova.iloc[0] > 0:
            bova_anual_sel = float((bova.iloc[-1] / bova.iloc[0]) ** (1.0 / (len(bova) / 252.0)) - 1.0)

    # Referência #4 (Entradas aleatórias) com média de 3 sementes determinísticas
    sharpes_rand: list[float] = []
    rets_rand: list[float] = []
    for sem in (42, 101, 202):
        r_aleat = rodar(base_sel, instanciar_estrategia("entradas_aleatorias", {"semente": sem}), capital, custos)
        m_aleat = resumo(r_aleat, cdi_sel, sementes=0)
        if _f(m_aleat.get("sharpe")) is not None:
            sharpes_rand.append(float(m_aleat["sharpe"]))
        if _f(m_aleat.get("retorno_anual")) is not None:
            rets_rand.append(float(m_aleat["retorno_anual"]))
    aleatoria_sharpe = float(np.median(sharpes_rand)) if sharpes_rand else 0.0
    aleatoria_ret = float(np.median(rets_rand)) if rets_rand else cdi_anual_sel

    # 3. Rodada 1: executa TODAS as estratégias disponíveis na janela de seleção
    brutos: dict[str, dict[str, Any]] = {}
    retornos_sel: dict[str, pd.Series] = {}
    sharpes_diarios: list[float] = []
    total_disp = max(len(disponiveis), 1)
    n_tentativas_total = 0

    for idx_s, spec in enumerate(disponiveis):
        params = parametros_padrao_estrategia(spec.id)
        try:
            res = rodar(base_sel, instanciar_estrategia(spec.id, params), capital, custos)
            met = resumo(res, cdi_sel, sementes=200)
            r_d = res.patrimonio.pct_change().dropna()
            exc = r_d - cdi_sel.reindex(r_d.index).fillna(0.0)
            sd_exc = float(exc.std(ddof=1)) if len(exc) > 1 else 0.0
            sr_d = float(exc.mean() / sd_exc) if sd_exc > 1e-12 else 0.0
            sharpes_diarios.append(sr_d)
            retornos_sel[spec.id] = r_d
            n_tentativas_total += 1

            brutos[spec.id] = {
                "spec": spec,
                "params": params,
                "metricas": met,
                "exc": exc.to_numpy(dtype=float),
                "erro": None,
            }
        except Exception as e:
            brutos[spec.id] = {
                "spec": spec,
                "params": params,
                "metricas": None,
                "exc": np.array([], dtype=float),
                "erro": str(e),
            }
        if on_progresso:
            on_progresso(0.10 + 0.55 * ((idx_s + 1) / total_disp))

    # Variância transversal dos Sharpes diários observados (usada no DSR)
    var_sr_d = float(np.var(sharpes_diarios, ddof=1)) if len(sharpes_diarios) > 1 else None

    # 4. Pré-filtro de seleção + custos em dobro + estabilidade com parâmetros vizinhos
    # Primeiro estima tentativas extras de vizinhos para que o DSR reflita TODAS as execuções!
    candidatas_pos_custo: list[str] = []
    custos_dobro = custos.dobrado()

    for sid, info in brutos.items():
        met = info["metricas"]
        spec: CatalogoEstrategiaSpec = info["spec"]
        if met is None:
            info["motivos"] = [f"Erro na execução: {info['erro']}"]
            continue

        trades = int(met.get("trades", 0))
        ret_anual = _f(met.get("retorno_anual"))
        sharpe = _f(met.get("sharpe"))
        ic_lo = _f(met.get("sharpe_ic90", (None, None))[0])
        motivos: list[str] = []

        if trades < min_trades:
            motivos.append(f"Poucas operações na seleção ({trades} < {min_trades}).")
        if ret_anual is None or ret_anual <= cdi_anual_sel:
            motivos.append("Retorno anual na seleção não superou o CDI.")
        if sharpe is None or sharpe <= aleatoria_sharpe:
            motivos.append("Sharpe não superou a régua de entradas aleatórias (#4).")
        if ic_lo is None or ic_lo <= 0.0:
            motivos.append("Intervalo de confiança de 90% do Sharpe inclui zero.")

        # Só gasta CPU rodando custos em dobro e vizinhos se passou nos filtros básicos
        ret_dobro: float | None = None
        estavel_viz: bool | None = None
        if not motivos:
            res_2x = rodar(base_sel, instanciar_estrategia(spec.id, info["params"]), capital, custos_dobro)
            m_2x = resumo(res_2x, cdi_sel, sementes=0)
            ret_dobro = _f(m_2x.get("retorno_anual"))
            if ret_dobro is None or ret_dobro <= cdi_anual_sel:
                motivos.append("Com custos em dobro, retorno anual ficou abaixo do CDI.")

        if not motivos and testar_vizinhos:
            vizs = _parametros_vizinhos(spec, info["params"])
            if vizs:
                ok_viz = 0
                for vp in vizs:
                    n_tentativas_total += 1
                    try:
                        rv = rodar(base_sel, instanciar_estrategia(spec.id, vp), capital, custos)
                        mv = resumo(rv, cdi_sel, sementes=0)
                        rv_anual = _f(mv.get("retorno_anual"))
                        if rv_anual is not None and rv_anual > cdi_anual_sel:
                            ok_viz += 1
                    except Exception:
                        pass
                estavel_viz = ok_viz >= 1
                if not estavel_viz:
                    motivos.append("Instável com parâmetros vizinhos (±20% caíram abaixo do CDI).")
            else:
                estavel_viz = True

        info["ret_dobro"] = ret_dobro
        info["estavel_viz"] = estavel_viz
        info["motivos"] = motivos
        if not motivos:
            candidatas_pos_custo.append(sid)

    if on_progresso:
        on_progresso(0.75)

    # 5. Calcula Deflated Sharpe Ratio para TODAS com o número TOTAL de tentativas
    sobreviventes_selecao: list[str] = []
    sr0_global = 0.0
    for sid, info in brutos.items():
        if info["metricas"] is None:
            info["dsr"] = None
            continue
        dsr_val, sr0_anual = deflated_sharpe_ratio(info["exc"], n_tentativas_total, var_sr_d)
        sr0_global = max(sr0_global, sr0_anual)
        info["dsr"] = dsr_val
        if sid in candidatas_pos_custo:
            if dsr_val < dsr_min:
                info["motivos"].append(
                    f"Não passou na correção de múltiplas tentativas (DSR {dsr_val:.2f} < {dsr_min:.2f} em {n_tentativas_total} testes)."
                )
            else:
                sobreviventes_selecao.append(sid)

    # Ordena sobreviventes por Sharpe decrescente e agrupa correlacionadas (> 0,70)
    sobreviventes_selecao.sort(
        key=lambda sid: float(_f(brutos[sid]["metricas"].get("sharpe")) or -99.0),
        reverse=True,
    )
    finalistas, cluster_por_id, lider_por_id = agrupar_correlacionadas(
        sobreviventes_selecao,
        retornos_sel,
        correlacao_max=correlacao_max,
    )

    if on_progresso:
        on_progresso(0.85)

    # Libera base_sel e seu cache de indicadores antes da etapa de reserva
    inicio_selecao_iso = pd.Timestamp(base_sel.datas[0]).date().isoformat()
    pregoes_selecao = len(base_sel.datas)
    del base_sel
    gc.collect()

    # 6. Teste ÚNICO das finalistas na janela de reserva intocada (holdout)
    cdi_res_only = base.cdi_diario.loc[data_inicio_reserva:]
    anos_res = max(len(cdi_res_only) / 252.0, 1e-6)
    cdi_anual_res = float((1.0 + cdi_res_only).prod() ** (1.0 / anos_res) - 1.0)

    resultados_reserva: dict[str, dict[str, Any]] = {}
    aprovadas: list[str] = []

    base_res_com_warm = (
        _cortar_intervalo_base(base, base.datas[idx_warm], base.datas[-1])
        if finalistas
        else None
    )

    for sid in finalistas:
        assert base_res_com_warm is not None
        info = brutos[sid]
        res_full = rodar(base_res_com_warm, instanciar_estrategia(sid, info["params"]), capital, custos)
        m_res = _metricas_na_janela(res_full, base_res_com_warm.cdi_diario, data_inicio_reserva)
        ret_res = _f(m_res.get("retorno_anual"))
        sh_res = _f(m_res.get("sharpe"))
        dd_res = _f(m_res.get("drawdown_max"))
        tr_res = int(m_res.get("trades", 0))

        resultados_reserva[sid] = {
            "retorno_anual": ret_res,
            "cdi_anual": _f(cdi_anual_res),
            "sharpe": sh_res,
            "drawdown_max": dd_res,
            "trades": tr_res,
        }

        if ret_res is not None and ret_res > cdi_anual_res and sh_res is not None and sh_res > 0.0:
            aprovadas.append(sid)
        else:
            info["motivos"].append(
                "Reprovada no teste único da janela de reserva (retorno anual ≤ CDI ou Sharpe ≤ 0 fora da amostra)."
            )

    if on_progresso:
        on_progresso(0.98)

    # 7. Monta placar completo (aprovadas, reprovadas e indisponíveis)
    placar: list[dict[str, Any]] = []
    for sid, info in brutos.items():
        spec: CatalogoEstrategiaSpec = info["spec"]
        met = info["metricas"]
        if sid in aprovadas:
            status = "aprovada"
        elif sid in finalistas:
            status = "reprovada_reserva"
        elif sid in sobreviventes_selecao:
            status = "eliminada_correlacao"
            lider = lider_por_id.get(sid, sid)
            info["motivos"].append(
                f"Correlação > {correlacao_max:.0%} com a representante do grupo ({lider})."
            )
        else:
            status = "reprovada_selecao"

        placar.append(
            {
                "numero": spec.numero,
                "id": spec.id,
                "nome": spec.nome,
                "familia": spec.familia,
                "fase": spec.fase,
                "status": status,
                "cluster": cluster_por_id.get(sid),
                "motivos": info["motivos"],
                "retorno_anual": _f(met.get("retorno_anual")) if met else None,
                "retorno_custos_dobro": info.get("ret_dobro"),
                "sharpe": _f(met.get("sharpe")) if met else None,
                "sharpe_ic90": [
                    _f(met["sharpe_ic90"][0]) if met else None,
                    _f(met["sharpe_ic90"][1]) if met else None,
                ],
                "dsr": _f(info.get("dsr")),
                "drawdown_max": _f(met.get("drawdown_max")) if met else None,
                "trades": int(met.get("trades", 0)) if met else 0,
                "acerto": _f(met.get("acerto")) if met else None,
                "estavel_vizinhos": info.get("estavel_viz"),
                "reserva": resultados_reserva.get(sid),
            }
        )

    for spec in indisponiveis:
        placar.append(
            {
                "numero": spec.numero,
                "id": spec.id,
                "nome": spec.nome,
                "familia": spec.familia,
                "fase": spec.fase,
                "status": "indisponivel",
                "cluster": None,
                "motivos": [spec.motivo_indisponivel or "Dados externos ainda indisponíveis."],
                "retorno_anual": None,
                "retorno_custos_dobro": None,
                "sharpe": None,
                "sharpe_ic90": [None, None],
                "dsr": None,
                "drawdown_max": None,
                "trades": 0,
                "acerto": None,
                "estavel_vizinhos": None,
                "reserva": None,
            }
        )

    ordem_status = {
        "aprovada": 0,
        "reprovada_reserva": 1,
        "eliminada_correlacao": 2,
        "reprovada_selecao": 3,
        "indisponivel": 4,
    }
    placar.sort(key=lambda r: (ordem_status.get(r["status"], 9), -(r["sharpe"] if r["sharpe"] is not None else -999.0), r["numero"]))

    return {
        "tipo": "triagem",
        "periodo_selecao": {
            "inicio": inicio_selecao_iso,
            "fim": pd.Timestamp(data_fim_selecao).date().isoformat(),
            "pregoes": pregoes_selecao,
        },
        "periodo_reserva": {
            "inicio": pd.Timestamp(data_inicio_reserva).date().isoformat(),
            "fim": pd.Timestamp(base.datas[-1]).date().isoformat(),
            "pregoes": n_reserva,
        },
        "parametros_triagem": {
            "min_trades": min_trades,
            "dsr_min": dsr_min,
            "correlacao_max": correlacao_max,
            "tentativas_contabilizadas": n_tentativas_total,
            "sharpe_nulo_esperado": _f(sr0_global),
        },
        "referencias": {
            "cdi_anual_selecao": _f(cdi_anual_sel),
            "cdi_anual_reserva": _f(cdi_anual_res),
            "bova11_anual_selecao": _f(bova_anual_sel),
            "aleatoria_retorno_anual": _f(aleatoria_ret),
            "aleatoria_sharpe": _f(aleatoria_sharpe),
        },
        "resumo": {
            "total_catalogo": len(specs),
            "avaliadas": len(disponiveis),
            "indisponiveis": len(indisponiveis),
            "passaram_selecao": len(sobreviventes_selecao),
            "finalistas_pos_correlacao": len(finalistas),
            "aprovadas_reserva": len(aprovadas),
        },
        "placar": placar,
        "aviso": "Resultado passado não garante resultado futuro. É esperado que poucas ou nenhuma estratégia sobreviva à triagem rigorosa.",
    }
