"""Testes dos 12 indicadores técnicos complementares (Fase 4)."""
import numpy as np
import pandas as pd

from backend.domain.indicators import calcular_indicadores, detectar_divergencia_macd


def _sample_ohlcv(n: int = 90, trend: float = 0.25) -> pd.DataFrame:
    idx = pd.bdate_range("2026-01-02", periods=n)
    base = 30.0 + np.cumsum(np.full(n, trend) + np.sin(np.arange(n) * 0.4) * 0.35)
    high = base + 0.6
    low = base - 0.6
    vol = np.full(n, 1_500_000.0) + np.arange(n) * 5_000.0
    return pd.DataFrame(
        {"Open": base - 0.1, "High": high, "Low": low, "Close": base, "Volume": vol},
        index=idx,
    )


def test_indicadores_v2_colunas_presentes_e_sem_nans_finais():
    df = calcular_indicadores(_sample_ohlcv(90, trend=0.25))
    expected_cols = [
        "ichimoku_tenkan", "ichimoku_kijun", "ichimoku_senkou_a", "ichimoku_senkou_b", "ichimoku_cloud_dir",
        "aroon_up", "aroon_down", "aroon_osc",
        "psar", "psar_dir",
        "stoch_rsi", "williams_r", "tsi", "ppo", "ppo_signal",
        "pivot_p", "pivot_r1", "pivot_r2", "pivot_s1", "pivot_s2",
        "ad_line", "ad_slope",
        "hv_20_series", "hv_percentile",
    ]
    for col in expected_cols:
        assert col in df.columns, f"Coluna ausente: {col}"
        assert pd.notna(df[col].iloc[-1]), f"NaN no último candle em {col}"


def test_tendencia_alta_produz_ichimoku_aroon_psar_positivos():
    df = calcular_indicadores(_sample_ohlcv(90, trend=0.35))
    last = df.iloc[-1]
    assert last["ichimoku_cloud_dir"] == 1
    assert last["aroon_osc"] > 0
    assert last["psar_dir"] == 1
    assert last["tsi"] > 0
    assert last["ppo"] > 0
    assert 0.0 <= last["stoch_rsi"] <= 100.0
    assert 0.0 <= last["hv_percentile"] <= 100.0


def test_pivot_points_respeitam_ordenacao_classica():
    df = calcular_indicadores(_sample_ohlcv(60))
    last = df.iloc[-1]
    assert last["pivot_s2"] <= last["pivot_s1"] <= last["pivot_p"] <= last["pivot_r1"] <= last["pivot_r2"]


def test_detectar_divergencia_macd_fail_safe():
    df = calcular_indicadores(_sample_ohlcv(60))
    alta, baixa = detectar_divergencia_macd(df, janela=20)
    assert isinstance(alta, bool)
    assert isinstance(baixa, bool)
