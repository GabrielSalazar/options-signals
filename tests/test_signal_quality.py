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
        "EXPLOSAO_SQUEEZE", "REVERSAO_EXAUSTAO", "MOMENTUM_CONTINUACAO"
    )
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
