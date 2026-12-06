"""Testes do Motor de Confluência em 5 Engines e 4 Métricas de Opções (Fase 4)."""
import numpy as np
import pandas as pd

from backend.domain.confluence import (
    calcular_confluencia,
    calcular_metricas_opcoes,
    classificar_estrategia_confluencia,
)
from backend.domain.indicators import calcular_indicadores


def _sample_df(trend: float = 0.30) -> pd.DataFrame:
    n = 90
    idx = pd.bdate_range("2026-01-02", periods=n)
    base = 35.0 + np.cumsum(np.full(n, trend) + np.sin(np.arange(n) * 0.3) * 0.25)
    return calcular_indicadores(pd.DataFrame(
        {
            "Open": base - 0.1,
            "High": base + 0.5,
            "Low": base - 0.4,
            "Close": base,
            "Volume": np.full(n, 2_000_000.0),
        },
        index=idx,
    ))


def test_confluencia_retorna_5_engines_normalizadas_0_100():
    df = _sample_df(trend=0.35)
    conf = calcular_confluencia(df, tipo_sinal="CALL", setup="MOMENTUM_CONTINUACAO", mtf_alinhado=True, iv_rank=25.0)
    assert conf["estrategia"] == "MOMENTUM"
    assert 0 <= conf["score_confluencia"] <= 100
    assert set(conf["engines"].keys()) == {"tendencia", "momentum", "reversao", "fluxo", "volatilidade"}
    for val in conf["engines"].values():
        assert 0 <= val <= 100
    assert len(conf["confirmadores"]) >= 1


def test_estrategia_adaptativa_por_setup_e_squeeze():
    assert classificar_estrategia_confluencia("REVERSAO_EXAUSTAO", False, False) == "REVERSAO"
    assert classificar_estrategia_confluencia("MOMENTUM_CONTINUACAO", True, False) == "EXPLOSAO"
    assert classificar_estrategia_confluencia("PULLBACK_TENDENCIA", False, False) == "MOMENTUM"


def test_metricas_opcoes_ev_skew_term_structure_liquidez():
    m = calcular_metricas_opcoes(
        premio=0.50,
        alvo1=0.90,
        stop=0.30,
        prob_profit=0.60,
        iv_impl=0.34,
        hv_20d=0.30,
        iv_rank=32.0,
        preco_tela=0.50,
        oi=6000,
        spread_pct=4.0,
        vol_ratio=1.8,
        dte=22,
    )
    # EV = 0.60 * 0.40 - 0.40 * 0.20 = 0.24 - 0.08 = 0.16 (+32%)
    assert m["ev_brl"] == 0.16
    assert m["ev_pct"] == 32.0
    assert m["iv_hv_spread_pp"] == 4.0
    assert m["iv_skew_pp"] == 4.0
    assert m["iv_term_structure"] == "CONTANGO"
    assert m["liquidity_score"] == 100
