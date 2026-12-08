"""Testes unitários do Pacote Anti-Ruído v1 (KER, CHOP, Squeeze, MTF, Expected Move e qualidade)."""
import numpy as np
import pandas as pd
import pytest

from backend.domain.indicators import (
    calcular_indicadores,
    calcular_tendencia_semanal,
    semanal_alinhado,
)
from backend.domain.signal_quality import (
    avaliar_qualidade_sinal,
    calcular_expected_move_e_breakeven,
)


def _df_diario(closes: np.ndarray, spread_hl: float = 0.5) -> pd.DataFrame:
    dates = pd.bdate_range("2026-01-02", periods=len(closes))
    close = pd.Series(closes, index=dates, dtype=float)
    return pd.DataFrame(
        {
            "Open": close - 0.1,
            "High": close + spread_hl,
            "Low": close - spread_hl,
            "Close": close,
            "Volume": np.full(len(closes), 20_000_000.0),
        },
        index=dates,
    )


def test_ker_e_chop_separam_tendencia_limpa_de_mercado_lateral():
    # Tendência linear limpa de alta
    df_trend = calcular_indicadores(_df_diario(np.linspace(30.0, 50.0, 80), spread_hl=0.2))
    assert df_trend["ker"].iloc[-1] > 0.80
    assert df_trend["chop"].iloc[-1] < 40.0

    # Mercado serrote (sobe e desce sem sair do lugar)
    serrote = 35.0 + np.where(np.arange(80) % 2 == 0, 1.5, -1.5)
    df_chop = calcular_indicadores(_df_diario(serrote, spread_hl=0.8))
    assert df_chop["ker"].iloc[-1] < 0.25
    assert df_chop["chop"].iloc[-1] > 61.8


def test_indicadores_anti_ruido_nao_geram_nan_em_preco_constante():
    df_flat = calcular_indicadores(_df_diario(np.full(60, 40.0), spread_hl=0.0))
    for col in ("ker", "chop", "atr_stretch", "squeeze_on", "squeeze_release"):
        assert col in df_flat.columns
        assert not df_flat[col].isna().any()


def test_tendencia_semanal_mtf_identifica_alta_baixa_e_alinhamento():
    df_alta = _df_diario(np.linspace(25.0, 45.0, 120))
    sem_alta = calcular_tendencia_semanal(df_alta)
    assert sem_alta["direcao"] == "ALTA"
    assert semanal_alinhado(sem_alta["direcao"], "CALL") is True
    assert semanal_alinhado(sem_alta["direcao"], "PUT") is False

    df_baixa = _df_diario(np.linspace(45.0, 25.0, 120))
    sem_baixa = calcular_tendencia_semanal(df_baixa)
    assert sem_baixa["direcao"] == "BAIXA"
    assert semanal_alinhado(sem_baixa["direcao"], "PUT") is True
    assert semanal_alinhado(sem_baixa["direcao"], "CALL") is False


def test_expected_move_e_breakeven_call_e_put():
    # PETR4 R$40, CALL K=42, prêmio R$1.00 -> breakeven R$43 (+7.5%)
    # IV 35%, 21 DTE -> EM ≈ 35% * sqrt(21/252) ≈ 10.1% -> 0.74σ
    res = calcular_expected_move_e_breakeven(
        preco=40.0, strike=42.0, premio=1.0, dte=21, iv_impl=0.35, tipo_sinal="CALL"
    )
    assert res["breakeven_preco"] == 43.0
    assert res["breakeven_dist_pct"] == 7.5
    assert res["expected_move_pct"] == pytest.approx(10.1, abs=0.2)
    assert res["breakeven_em_sigmas"] == pytest.approx(0.74, abs=0.05)

    # PUT K=38, prêmio R$1.00 -> breakeven R$37 (+7.5% de queda)
    res_put = calcular_expected_move_e_breakeven(
        preco=40.0, strike=38.0, premio=1.0, dte=21, iv_impl=0.35, tipo_sinal="PUT"
    )
    assert res_put["breakeven_preco"] == 37.0
    assert res_put["breakeven_dist_pct"] == 7.5


def test_avaliar_qualidade_sinal_limpo_vs_ruidoso():
    limpo = avaliar_qualidade_sinal({
        "tipo_sinal": "CALL",
        "ker": 0.62,
        "chop": 34.0,
        "atr_stretch": 1.1,
        "mtf_alinhado": True,
        "breakeven_em_sigmas": 0.7,
        "squeeze_release": True,
        "iv_premium": 0.85,
        "vetos_v2": [],
    })
    assert limpo["nivel"] == "ALTA"
    assert limpo["alertas"] == []
    assert limpo["sem_vetos"] is True
    assert "TTM Squeeze disparado" in limpo["confirmacoes"]
    assert "alinhado à tendência semanal" in limpo["confirmacoes"]

    ruidoso = avaliar_qualidade_sinal({
        "tipo_sinal": "CALL",
        "ker": 0.15,
        "chop": 68.0,
        "atr_stretch": 3.2,
        "mtf_alinhado": False,
        "breakeven_em_sigmas": 2.1,
        "vetos_v2": [{"id": "VETO_ADX", "modo": "shadow", "motivo": "ADX 12"}],
    })
    assert ruidoso["nivel"] == "BAIXA"
    assert ruidoso["sem_vetos"] is False
    assert len(ruidoso["alertas"]) == 5


def test_core_engine_anexa_metricas_anti_ruido_e_expected_move(monkeypatch):
    from backend.services import core_engine
    from tests.test_core_engine import _make_df, _relax_and_mock

    _relax_and_mock(monkeypatch)
    df = _make_df(0)

    sinal = core_engine.analisar_ativo("TESTE3", "Teste SA", df_provided=df, indicators_calculated=True)

    assert sinal is not None
    assert sinal["ker"] is not None and 0.0 <= sinal["ker"] <= 1.0
    assert sinal["chop"] is not None and 0.0 <= sinal["chop"] <= 100.0
    assert sinal["atr_stretch"] is not None
    assert isinstance(sinal["squeeze_on"], bool)
    assert isinstance(sinal["squeeze_release"], bool)
    assert sinal["expected_move_pct"] is not None and sinal["expected_move_pct"] > 0
    assert sinal["breakeven_preco"] is not None
    assert sinal["qualidade_sinal"]["nivel"] in ("ALTA", "MEDIA", "BAIXA")
    assert isinstance(sinal["qualidade_sinal"]["sem_vetos"], bool)
    assert sinal["setup_operacional"] in (
        "ROMPIMENTO_DONCHIAN", "PULLBACK_TENDENCIA", "TENDENCIA_ESTRUTURAL",
        "EXPLOSAO_SQUEEZE", "REVERSAO_EXAUSTAO", "MOMENTUM_CONTINUACAO",
    )
    assert sinal["roc_10"] is not None
    assert sinal["plano_gestao"]


def test_vencimento_mensal_rola_automaticamente_quando_dte_menor_que_15():
    from datetime import date

    from backend.domain.options_math import _proximo_vencimento_b3

    # Em 03/12/2026, a 3ª sexta de dez (18/12) tem DTE=11 (< 15) → rola para 15/01/2027 (mensal)
    mes, ano, dte, tipo = _proximo_vencimento_b3(hoje=date(2026, 12, 3))
    assert (mes, ano, tipo) == (1, 2027, "mensal")
    assert 25 <= dte <= 35

    # Em 04/11/2026, a 3ª sexta de nov (20/11) tem DTE=11 (< 15) → rola para 18/12/2026 (mensal)
    mes2, ano2, dte2, tipo2 = _proximo_vencimento_b3(hoje=date(2026, 11, 4))
    assert (mes2, ano2, tipo2) == (12, 2026, "mensal")
    assert 25 <= dte2 <= 35


def test_classificar_setup_e_gestao_por_racional_e_moneyness():
    from backend.domain.signal_quality import classificar_setup_e_gestao

    # Reversão estilo TAB ATM
    rev = classificar_setup_e_gestao({
        "tipo_sinal": "CALL", "moneyness": "ATM", "rsi": 22.0, "stoch_k": 15.0,
        "preco_acao": 14.30, "preco_tela": 1.36, "dte": 30,
    })
    assert rev["setup_operacional"] == "REVERSAO_EXAUSTAO"
    assert rev["premio_pct_spot"] == pytest.approx(9.5, abs=0.1)
    assert "Escada" in rev["plano_gestao"]
    assert rev["alerta_rolagem"] is False

    # Explosão Squeeze OTM com DTE curto (alerta de rolagem)
    sq = classificar_setup_e_gestao({
        "tipo_sinal": "CALL", "moneyness": "OTM", "squeeze_release": True,
        "preco_acao": 40.0, "preco_tela": 0.80, "dte": 9,
    })
    assert sq["setup_operacional"] == "EXPLOSAO_SQUEEZE"
    assert sq["premio_pct_spot"] == 2.0
    assert "Alvo 1 (+25%)" in sq["plano_gestao"]
    assert sq["alerta_rolagem"] is True

    # Momentum / Continuação PUT
    mom = classificar_setup_e_gestao({
        "tipo_sinal": "PUT", "moneyness": "ITM", "rsi": 42.0, "stoch_k": 30.0,
        "preco_acao": 31.21, "preco_tela": 2.14, "dte": 30,
    })
    assert mom["setup_operacional"] == "MOMENTUM_CONTINUACAO"

    # Rompimento Donchian 20D e Pullback na Tendência
    romp = classificar_setup_e_gestao({
        "tipo_sinal": "CALL", "moneyness": "ATM", "gatilhos_ids": ["G24", "G5"],
        "preco_acao": 40.0, "preco_tela": 2.40, "dte": 25,
    })
    assert romp["setup_operacional"] == "ROMPIMENTO_DONCHIAN"
    assert romp["setup_operacional_label"] == "Rompimento 20D"

    pb = classificar_setup_e_gestao({
        "tipo_sinal": "PUT", "moneyness": "ITM", "gatilhos_ids": ["B25", "B10"],
        "preco_acao": 30.0, "preco_tela": 2.50, "dte": 25,
    })
    assert pb["setup_operacional"] == "PULLBACK_TENDENCIA"
    assert pb["setup_operacional_label"] == "Pullback Tendência"


def test_indicadores_cobertura_roc_ret20_donchian_nan_safe():
    df_flat = calcular_indicadores(_df_diario(np.full(60, 40.0), spread_hl=0.0))
    for col in ("roc_10", "ret_20", "donchian_high_20", "donchian_low_20"):
        assert col in df_flat.columns
        assert not df_flat[col].isna().any()

    df_up = calcular_indicadores(_df_diario(np.linspace(20.0, 40.0, 60), spread_hl=0.3))
    assert df_up["roc_10"].iloc[-1] > 0
    assert df_up["ret_20"].iloc[-1] > 0
    # donchian_high_20 é shiftado (exclui o candle atual)
    assert df_up["donchian_high_20"].iloc[-1] < df_up["High"].iloc[-1]


def test_classificar_rs_ibov_e_impacto_na_qualidade():
    from backend.domain.signal_quality import classificar_rs_ibov

    # CALL: ativo +10% vs IBOV +2% -> RS +8.0 (alinhado)
    rs, aligned = classificar_rs_ibov(10.0, 2.0, "CALL")
    assert rs == 8.0 and aligned is True

    # CALL: ativo -5% vs IBOV +2% -> RS -7.0 (contra)
    rs_bad, aligned_bad = classificar_rs_ibov(-5.0, 2.0, "CALL")
    assert rs_bad == -7.0 and aligned_bad is False

    # PUT: ativo -8% vs IBOV +1% -> RS -9.0 (alinhado à queda)
    rs_put, aligned_put = classificar_rs_ibov(-8.0, 1.0, "PUT")
    assert rs_put == -9.0 and aligned_put is True

    # Neutro
    rs_neu, aligned_neu = classificar_rs_ibov(3.0, 2.0, "CALL")
    assert rs_neu == 1.0 and aligned_neu is None

    q_ok = avaliar_qualidade_sinal({"tipo_sinal": "CALL", "rs_ibov_20d": 8.0, "rs_ibov_alinhado": True})
    assert any("força relativa a favor" in c for c in q_ok["confirmacoes"])

    q_contra = avaliar_qualidade_sinal({"tipo_sinal": "CALL", "rs_ibov_20d": -7.0, "rs_ibov_alinhado": False})
    assert any("contra força relativa" in a for a in q_contra["alertas"])


def test_gatilho_g24_rompimento_donchian_suprime_b3_b11_e_espelho_b24(monkeypatch):
    from backend.services import core_engine
    from backend.services.core_engine import _avaliar_gatilhos

    # Comportamento ativo dos G24–G28 (default é shadow até a validação da Fase 4)
    monkeypatch.setitem(core_engine.CONFIG, "gatilhos_v3_mode", "ativo")
    df = calcular_indicadores(_df_diario(np.full(50, 30.0), spread_hl=0.2))
    # Rompimento altista confirmado: fecha bem acima do Donchian 20D, volume 2x, ADX 30, CLV 0.8, ROC > 0
    ultimo = df.iloc[-1].copy()
    penult = df.iloc[-2].copy()
    penult["resistencia_20"] = 30.2
    ultimo["Open"] = 30.3
    ultimo["High"] = 32.0
    ultimo["Low"] = 30.2
    ultimo["Close"] = 31.8
    ultimo["donchian_high_20"] = 30.2
    ultimo["bb_upper"] = 31.0
    ultimo["clv"] = 0.78
    ultimo["adx"] = 30.0
    ultimo["roc_10"] = 6.0

    gat = _avaliar_gatilhos(df, ultimo, penult, preco=31.8, vol_med=10_000_000.0, volume=20_000_000.0)
    assert "G24" in gat["ids_alta"]
    assert "B3" not in gat["ids_baixa"]
    assert "B11" not in gat["ids_baixa"]
    assert "G5" in gat["ids_alta"]
    assert "B10" not in gat["ids_baixa"]

    # Espelho baixista: B24 suprime G3 e G8, e volume vermelho só dispara B10 (não G5)
    ultimo_b = df.iloc[-1].copy()
    penult_b = df.iloc[-2].copy()
    penult_b["suporte_20"] = 29.8
    ultimo_b["Open"] = 29.7
    ultimo_b["High"] = 29.8
    ultimo_b["Low"] = 28.0
    ultimo_b["Close"] = 28.2
    ultimo_b["donchian_low_20"] = 29.8
    ultimo_b["bb_lower"] = 29.0
    ultimo_b["clv"] = -0.78
    ultimo_b["adx"] = 30.0
    ultimo_b["roc_10"] = -6.0

    gat_b = _avaliar_gatilhos(df, ultimo_b, penult_b, preco=28.2, vol_med=10_000_000.0, volume=20_000_000.0)
    assert "B24" in gat_b["ids_baixa"]
    assert "G3" not in gat_b["ids_alta"]
    assert "G8" not in gat_b["ids_alta"]
    assert "B10" in gat_b["ids_baixa"]
    assert "G5" not in gat_b["ids_alta"]


def test_gatilhos_g25_g26_g27_e_espelhos_baixa(monkeypatch):
    from backend.services import core_engine
    from backend.services.core_engine import _avaliar_gatilhos

    # Comportamento ativo dos G24–G28 (default é shadow até a validação da Fase 4)
    monkeypatch.setitem(core_engine.CONFIG, "gatilhos_v3_mode", "ativo")
    df = calcular_indicadores(_df_diario(np.full(50, 30.0), spread_hl=0.2))
    ultimo = df.iloc[-1].copy()
    penult = df.iloc[-2].copy()

    # Alta: Pullback EMA21 (G25) + Squeeze Release (G26) + VWAP+CMF (G27)
    ultimo["Open"] = 30.2
    ultimo["High"] = 31.2
    ultimo["Low"] = 29.9
    ultimo["Close"] = 31.0
    ultimo["ema9"] = 30.8
    ultimo["ema21"] = 30.0
    ultimo["ema50"] = 28.5
    ultimo["supertrend_dir"] = 1
    ultimo["atr"] = 0.6
    ultimo["clv"] = 0.69
    ultimo["rsi"] = 52.0
    ultimo["squeeze_release"] = True
    ultimo["macd_diff"] = 0.15
    ultimo["vwap"] = 30.5
    ultimo["cmf"] = 0.12
    penult["Close"] = 30.3
    penult["vwap"] = 30.4

    gat = _avaliar_gatilhos(df, ultimo, penult, preco=31.0, vol_med=10_000_000.0, volume=10_000_000.0)
    assert "G25" in gat["ids_alta"]
    assert "G26" in gat["ids_alta"]
    assert "G27" in gat["ids_alta"]

    # Baixa: Pullback EMA21 (B25) + Squeeze Release (B26) + VWAP+CMF (B27)
    ultimo_b = df.iloc[-1].copy()
    penult_b = df.iloc[-2].copy()
    ultimo_b["Open"] = 29.8
    ultimo_b["High"] = 30.1
    ultimo_b["Low"] = 28.8
    ultimo_b["Close"] = 29.0
    ultimo_b["ema9"] = 29.2
    ultimo_b["ema21"] = 30.0
    ultimo_b["ema50"] = 31.5
    ultimo_b["supertrend_dir"] = -1
    ultimo_b["atr"] = 0.6
    ultimo_b["clv"] = -0.69
    ultimo_b["rsi"] = 48.0
    ultimo_b["squeeze_release"] = True
    ultimo_b["macd_diff"] = -0.15
    ultimo_b["vwap"] = 29.5
    ultimo_b["cmf"] = -0.12
    penult_b["Close"] = 29.7
    penult_b["vwap"] = 29.6

    gat_b = _avaliar_gatilhos(df, ultimo_b, penult_b, preco=29.0, vol_med=10_000_000.0, volume=10_000_000.0)
    assert "B25" in gat_b["ids_baixa"]
    assert "B26" in gat_b["ids_baixa"]
    assert "B27" in gat_b["ids_baixa"]


def test_gatilho_g28_b28_tendencia_estrutural_e_supressao_contra_sinais(monkeypatch):
    from backend.domain.signal_quality import classificar_setup_e_gestao
    from backend.services import core_engine
    from backend.services.core_engine import _avaliar_gatilhos

    # Comportamento ativo dos G24–G28 (default é shadow até a validação da Fase 4)
    monkeypatch.setitem(core_engine.CONFIG, "gatilhos_v3_mode", "ativo")
    # Baixa estrutural (estilo CXSE3/VBBR3): abaixo de EMA9/21/50/200 + SuperTrend -1 + OBV caindo + candle -3%
    df_b = calcular_indicadores(_df_diario(np.linspace(35.0, 28.0, 50), spread_hl=0.2))
    df_b["obv"] = np.linspace(1_000_000.0, 0.0, len(df_b))
    ultimo_b = df_b.iloc[-1].copy()
    penult_b = df_b.iloc[-2].copy()
    penult_b["suporte_20"] = 27.5
    penult_b["Close"] = 28.0
    ultimo_b["Open"] = 28.0
    ultimo_b["High"] = 28.1
    ultimo_b["Low"] = 27.0
    ultimo_b["Close"] = 27.1
    ultimo_b["rsi"] = 42.0
    ultimo_b["stoch_k"] = 35.0
    ultimo_b["ema9"] = 28.5
    ultimo_b["ema21"] = 29.0
    ultimo_b["ema50"] = 30.0
    ultimo_b["ema200"] = 31.0
    ultimo_b["supertrend_dir"] = -1
    ultimo_b["clv"] = -0.82
    ultimo_b["adx"] = 24.0
    ultimo_b["bb_lower"] = 27.4

    gat_b = _avaliar_gatilhos(df_b, ultimo_b, penult_b, preco=27.1, vol_med=10_000_000.0, volume=10_000_000.0)
    assert "B28" in gat_b["ids_baixa"]
    assert "G3" not in gat_b["ids_alta"]
    assert "G8" not in gat_b["ids_alta"]

    # Alta estrutural (espelho simétrico): acima de EMA9/21/50/200 + SuperTrend +1 + OBV subindo + candle +3%
    df_a = calcular_indicadores(_df_diario(np.linspace(25.0, 32.0, 50), spread_hl=0.2))
    df_a["obv"] = np.linspace(0.0, 1_000_000.0, len(df_a))
    ultimo_a = df_a.iloc[-1].copy()
    penult_a = df_a.iloc[-2].copy()
    penult_a["resistencia_20"] = 33.0
    penult_a["Close"] = 32.0
    ultimo_a["Open"] = 32.0
    ultimo_a["High"] = 33.1
    ultimo_a["Low"] = 31.9
    ultimo_a["Close"] = 33.0
    ultimo_a["rsi"] = 58.0
    ultimo_a["stoch_k"] = 65.0
    ultimo_a["ema9"] = 31.5
    ultimo_a["ema21"] = 31.0
    ultimo_a["ema50"] = 30.0
    ultimo_a["ema200"] = 29.0
    ultimo_a["supertrend_dir"] = 1
    ultimo_a["clv"] = 0.83
    ultimo_a["adx"] = 24.0
    ultimo_a["bb_upper"] = 32.8

    gat_a = _avaliar_gatilhos(df_a, ultimo_a, penult_a, preco=33.0, vol_med=10_000_000.0, volume=10_000_000.0)
    assert "G28" in gat_a["ids_alta"]
    assert "B3" not in gat_a["ids_baixa"]
    assert "B11" not in gat_a["ids_baixa"]

    setup_info = classificar_setup_e_gestao({
        "tipo_sinal": "PUT", "moneyness": "ATM", "gatilhos_ids": ["B28", "B8"],
        "preco_acao": 31.21, "preco_tela": 2.14, "dte": 25,
    })
    assert setup_info["setup_operacional"] == "TENDENCIA_ESTRUTURAL"
    assert setup_info["setup_operacional_label"] == "Tendência Estrutural"
