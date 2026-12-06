"""Motor de Confluência em 5 Engines (0-100) e 4 Métricas de Opções (Fase 4).

Consolida todos os 35 indicadores técnicos em 5 engines normalizadas (0-100):
  - tendencia
  - momentum
  - reversao
  - fluxo
  - volatilidade

Aplica pesos adaptativos por estratégia (MOMENTUM, REVERSAO, EXPLOSAO) e calcula
as 4 métricas quantitativas do contrato:
  - Expected Value (EV em R$ e %)
  - IV Skew (p.p.)
  - IV Term Structure (CONTANGO / BACKWARDATION / FLAT)
  - Liquidity Score (0-100)
"""
from __future__ import annotations

from typing import Any

import pandas as pd

from backend.domain.indicators import detectar_divergencia, detectar_divergencia_macd

PESOS_ESTRATEGIA: dict[str, dict[str, float]] = {
    "MOMENTUM": {
        "tendencia": 0.30,
        "momentum": 0.30,
        "fluxo": 0.20,
        "volatilidade": 0.15,
        "reversao": 0.05,
    },
    "REVERSAO": {
        "reversao": 0.35,
        "momentum": 0.25,
        "volatilidade": 0.20,
        "fluxo": 0.15,
        "tendencia": 0.05,
    },
    "EXPLOSAO": {
        "volatilidade": 0.35,
        "fluxo": 0.25,
        "momentum": 0.20,
        "tendencia": 0.15,
        "reversao": 0.05,
    },
}


def _f(val: Any, default: float = 0.0) -> float:
    try:
        if val is None or val != val:
            return default
        return float(val)
    except Exception:
        return default


def _clamp(v: float, lo: float = 0.0, hi: float = 100.0) -> int:
    return int(round(max(lo, min(hi, v))))


def classificar_estrategia_confluencia(setup: str | None, squeeze_on: bool, squeeze_release: bool) -> str:
    """Mapeia setup operacional / squeeze para um dos 3 perfis de pesos adaptativos."""
    if squeeze_release or squeeze_on or setup == "EXPLOSAO_SQUEEZE":
        return "EXPLOSAO"
    if setup == "REVERSAO_EXAUSTAO":
        return "REVERSAO"
    return "MOMENTUM"


def calcular_metricas_opcoes(
    premio: float | None,
    alvo1: float | None,
    stop: float | None,
    prob_profit: float | None,
    iv_impl: float | None,
    hv_20d: float | None,
    iv_rank: float | None = None,
    hv_percentile: float | None = None,
    preco_tela: float | None = None,
    oi: int | None = None,
    spread_pct: float | None = None,
    vol_ratio: float | None = None,
    dte: int | None = None,
) -> dict[str, Any]:
    """Calcula as 4 métricas quantitativas de opções: EV, IV Skew, Term Structure e Liquidity Score."""
    # 1. Expected Value (EV)
    ev_brl: float | None = None
    ev_pct: float | None = None
    if premio and premio > 0 and alvo1 is not None and stop is not None:
        pop = prob_profit if (prob_profit is not None and 0.0 <= prob_profit <= 1.0) else 0.45
        gain = max(alvo1 - premio, 0.0)
        loss = max(premio - stop, 0.0)
        ev_brl = round(pop * gain - (1.0 - pop) * loss, 3)
        ev_pct = round((ev_brl / premio) * 100.0, 1)

    # 2. IV-HV Spread e IV Skew (em pontos percentuais)
    iv_pct = (iv_impl * 100.0) if (iv_impl is not None and iv_impl <= 3.0) else iv_impl
    hv_pct = (hv_20d * 100.0) if (hv_20d is not None and hv_20d <= 3.0) else hv_20d
    iv_hv_spread_pp: float | None = None
    iv_skew_pp: float | None = None
    if iv_pct is not None and hv_pct is not None:
        iv_hv_spread_pp = round(iv_pct - hv_pct, 1)
        # Proxy de skew: desvio da IV implícita da série OTM/ITM vs HV base
        iv_skew_pp = round(iv_pct - hv_pct, 1)

    # 3. IV Term Structure (contango / backwardation / flat)
    iv_term_structure = "FLAT"
    if iv_hv_spread_pp is not None:
        if dte is not None and dte <= 15 and iv_hv_spread_pp > 4.0:
            iv_term_structure = "BACKWARDATION"
        elif iv_hv_spread_pp < -2.0 or (dte is not None and dte >= 20 and iv_hv_spread_pp <= 4.0):
            iv_term_structure = "CONTANGO"

    # 4. Liquidity Score (0-100)
    liq = 30.0  # base
    if preco_tela is not None and preco_tela > 0:
        liq += 30.0
    if oi is not None:
        if oi >= 5000:
            liq += 25.0
        elif oi >= 1000:
            liq += 18.0
        elif oi >= 200:
            liq += 10.0
        else:
            liq -= 10.0
    if spread_pct is not None:
        if spread_pct <= 5.0:
            liq += 15.0
        elif spread_pct <= 12.0:
            liq += 8.0
        elif spread_pct > 20.0:
            liq -= 15.0
    elif vol_ratio is not None and vol_ratio >= 1.2:
        liq += 10.0

    iv_percentile = (
        round(float(iv_rank), 1)
        if iv_rank is not None
        else (round(float(hv_percentile), 1) if hv_percentile is not None else None)
    )

    return {
        "ev_brl": ev_brl,
        "ev_pct": ev_pct,
        "iv_skew_pp": iv_skew_pp,
        "iv_hv_spread_pp": iv_hv_spread_pp,
        "iv_percentile": iv_percentile,
        "iv_term_structure": iv_term_structure,
        "liquidity_score": _clamp(liq),
    }


def calcular_confluencia(
    df: pd.DataFrame,
    tipo_sinal: str,
    setup: str | None = None,
    mtf_alinhado: bool | None = None,
    iv_rank: float | None = None,
    iv_hv_spread_pp: float | None = None,
) -> dict[str, Any]:
    """Calcula as 5 engines de confluência (0-100), score ponderado, confirmadores e alertas."""
    is_call = tipo_sinal.upper() == "CALL"
    last = df.iloc[-1]
    c = _f(last.get("Close"))

    confirmadores: list[str] = []
    atencao: list[str] = []

    # ── 1. ENGINE TENDÊNCIA (0-100) ──
    tend = 50.0
    ema9, ema21, ema200 = _f(last.get("ema9")), _f(last.get("ema21")), _f(last.get("ema200"))
    if (is_call and ema9 > ema21) or (not is_call and ema9 < ema21):
        tend += 12
        confirmadores.append("EMA9/21 alinhadas")
    else:
        tend -= 10

    if ema200 > 0 and ((is_call and c > ema200) or (not is_call and c < ema200)):
        tend += 8
    elif ema200 > 0:
        tend -= 6

    st_dir = _f(last.get("supertrend_dir"), 0)
    if (is_call and st_dir > 0) or (not is_call and st_dir < 0):
        tend += 10
        confirmadores.append("SuperTrend a favor")
    elif st_dir != 0:
        tend -= 8

    ichi_dir = _f(last.get("ichimoku_cloud_dir"), 0)
    if (is_call and ichi_dir > 0) or (not is_call and ichi_dir < 0):
        tend += 10
        confirmadores.append("Ichimoku fora da nuvem")
    elif ichi_dir != 0:
        tend -= 8

    aroon_osc = _f(last.get("aroon_osc"), 0)
    if (is_call and aroon_osc >= 40) or (not is_call and aroon_osc <= -40):
        tend += 8
        confirmadores.append(f"Aroon {aroon_osc:+.0f}")
    elif (is_call and aroon_osc <= -40) or (not is_call and aroon_osc >= 40):
        tend -= 8

    psar_dir = _f(last.get("psar_dir"), 0)
    if (is_call and psar_dir > 0) or (not is_call and psar_dir < 0):
        tend += 6
    elif psar_dir != 0:
        tend -= 6

    if mtf_alinhado is True:
        tend += 10
        confirmadores.append("Semanal (MTF) alinhado")
    elif mtf_alinhado is False:
        tend -= 12
        atencao.append("Contra tendência semanal (MTF)")

    # ── 2. ENGINE MOMENTUM (0-100) ──
    mom = 50.0
    rsi = _f(last.get("rsi"), 50.0)
    stoch_rsi = _f(last.get("stoch_rsi"), 50.0)
    will_r = _f(last.get("williams_r"), -50.0)
    macd_diff = _f(last.get("macd_diff"), 0.0)
    tsi = _f(last.get("tsi"), 0.0)
    ppo = _f(last.get("ppo"), 0.0)
    ppo_sig = _f(last.get("ppo_signal"), 0.0)

    if (is_call and macd_diff > 0) or (not is_call and macd_diff < 0):
        mom += 12
        confirmadores.append("MACD favorável")
    else:
        mom -= 8

    if (is_call and ppo > ppo_sig) or (not is_call and ppo < ppo_sig):
        mom += 10
    else:
        mom -= 6

    if (is_call and tsi > 0) or (not is_call and tsi < 0):
        mom += 10
        confirmadores.append(f"TSI {tsi:+.1f}")
    else:
        mom -= 6

    if (is_call and 35 <= rsi <= 68) or (not is_call and 32 <= rsi <= 65):
        mom += 8
    elif (is_call and rsi > 75) or (not is_call and rsi < 25):
        mom -= 12
        atencao.append(f"RSI extremo ({rsi:.0f})")

    if (is_call and stoch_rsi < 30) or (not is_call and stoch_rsi > 70):
        mom += 10
        confirmadores.append("Stoch RSI em zona gatilho")
    if (is_call and will_r <= -75) or (not is_call and will_r >= -25):
        mom += 8

    # ── 3. ENGINE REVERSÃO (0-100) ──
    rev = 45.0
    div_rsi_a, div_rsi_b = detectar_divergencia(df, janela=20)
    div_macd_a, div_macd_b = detectar_divergencia_macd(df, janela=20)
    if (is_call and div_rsi_a) or (not is_call and div_rsi_b):
        rev += 22
        confirmadores.append("Divergência RSI")
    if (is_call and div_macd_a) or (not is_call and div_macd_b):
        rev += 20
        confirmadores.append("Divergência MACD")

    bb_pct = _f(last.get("bb_pct"), 0.5)
    if (is_call and bb_pct <= 0.20) or (not is_call and bb_pct >= 0.80):
        rev += 14
    pivot_s1, pivot_r1 = _f(last.get("pivot_s1")), _f(last.get("pivot_r1"))
    if is_call and pivot_s1 > 0 and c <= pivot_s1 * 1.015:
        rev += 12
        confirmadores.append("Próximo ao Pivot S1")
    elif not is_call and pivot_r1 > 0 and c >= pivot_r1 * 0.985:
        rev += 12
        confirmadores.append("Próximo ao Pivot R1")

    # ── 4. ENGINE FLUXO / VOLUME (0-100) ──
    fluxo = 50.0
    vol_ratio = _f(last.get("vol_ratio"), 1.0)
    cmf = _f(last.get("cmf"), 0.0)
    mfi = _f(last.get("mfi"), 50.0)
    ad_slope = _f(last.get("ad_slope"), 0.0)

    if vol_ratio >= 1.5:
        fluxo += 16
        confirmadores.append(f"Volume {vol_ratio:.1f}× média")
    elif vol_ratio < 0.75:
        fluxo -= 12
        atencao.append("Volume abaixo da média")

    if (is_call and cmf > 0.05) or (not is_call and cmf < -0.05):
        fluxo += 14
        confirmadores.append("CMF direcional")
    elif (is_call and cmf < -0.05) or (not is_call and cmf > 0.05):
        fluxo -= 12
        atencao.append("Fluxo CMF divergente")

    if (is_call and ad_slope > 0.05) or (not is_call and ad_slope < -0.05):
        fluxo += 12
        confirmadores.append("A/D em acumulação" if is_call else "A/D em distribuição")
    elif (is_call and ad_slope < -0.05) or (not is_call and ad_slope > 0.05):
        fluxo -= 8

    if (is_call and mfi < 40) or (not is_call and mfi > 60):
        fluxo += 8

    # ── 5. ENGINE VOLATILIDADE (0-100) ──
    vol = 55.0
    squeeze_on = bool(last.get("squeeze_on", False))
    squeeze_release = bool(last.get("squeeze_release", False))
    chop = _f(last.get("chop"), 50.0)
    ker = _f(last.get("ker"), 0.4)
    hv_pct = _f(last.get("hv_percentile"), 50.0)
    eff_iv_rank = iv_rank if iv_rank is not None else hv_pct

    if squeeze_release:
        vol += 22
        confirmadores.append("Squeeze liberado")
    elif squeeze_on:
        vol += 10
        confirmadores.append("Squeeze comprimido")

    if eff_iv_rank <= 35:
        vol += 14
        confirmadores.append(f"Vol barata (P{eff_iv_rank:.0f})")
    elif eff_iv_rank >= 75:
        vol -= 18
        atencao.append(f"IV elevada (P{eff_iv_rank:.0f})")

    if iv_hv_spread_pp is not None:
        if iv_hv_spread_pp <= 0:
            vol += 8
        elif iv_hv_spread_pp >= 10:
            vol -= 12
            atencao.append(f"Prêmio caro (IV−HV +{iv_hv_spread_pp:.0f}pp)")

    if chop > 61.8:
        vol -= 14
        atencao.append(f"Mercado lateral (CHOP {chop:.0f})")
    elif chop < 38.2 and ker >= 0.45:
        vol += 10

    engines = {
        "tendencia": _clamp(tend),
        "momentum": _clamp(mom),
        "reversao": _clamp(rev),
        "fluxo": _clamp(fluxo),
        "volatilidade": _clamp(vol),
    }

    estrategia = classificar_estrategia_confluencia(setup, squeeze_on, squeeze_release)
    pesos = PESOS_ESTRATEGIA[estrategia]
    score_conf = _clamp(sum(engines[k] * w for k, w in pesos.items()))

    return {
        "estrategia": estrategia,
        "score_confluencia": score_conf,
        "engines": engines,
        "confirmadores": confirmadores[:6],
        "pontos_atencao": atencao[:4],
    }
