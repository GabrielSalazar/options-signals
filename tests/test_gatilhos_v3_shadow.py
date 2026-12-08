"""Gatilhos G24–G28/B24–B28 em shadow (gatilhos_v3_mode), espelhando a Camada PUCK.

Em shadow (default) eles continuam sendo avaliados e vão para a telemetria v2
(`gatilhos_v2_ids`/`gatilhos_v2`, persistida em signals) com 0 pontos, sem
suprimir G3/G8/B3/B11 e sem entrar nas listas principais (famílias, classe,
texto do sinal). Com gatilhos_v3_mode="ativo" volta o comportamento de
db05cc2/67f554c: pontos, supressão de contra-sinais e IDs nas listas principais.
"""
import numpy as np
import pandas as pd
import pytest
from pydantic import ValidationError

from backend.core.settings import MotorSettings
from backend.domain.indicators import calcular_indicadores
from backend.domain.scoring import GATILHOS
from backend.domain.signal_quality import classificar_setup_e_gestao
from backend.services import core_engine
from backend.services.core_engine import _avaliar_gatilhos

V3_IDS = {"G24", "G25", "G26", "G27", "G28", "G29", "B24", "B25", "B26", "B27", "B28", "B29"}


def _df_diario(closes: np.ndarray, spread_hl: float = 0.2) -> pd.DataFrame:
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


def _cenario_rompimento_alta():
    """Rompimento Donchian 20D altista (G24) com preço colado em resistência 20D
    e Bollinger superior — antes de db05cc2 isso disparava B3 e B11."""
    df = calcular_indicadores(_df_diario(np.full(50, 30.0)))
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
    return df, ultimo, penult, dict(preco=31.8, vol_med=10_000_000.0, volume=20_000_000.0)


def _cenario_rompimento_baixa():
    """Rompimento Donchian 20D baixista (B24) com preço em suporte 20D e
    Bollinger inferior — antes de db05cc2 isso disparava G3 e G8."""
    df = calcular_indicadores(_df_diario(np.full(50, 30.0)))
    ultimo = df.iloc[-1].copy()
    penult = df.iloc[-2].copy()
    penult["suporte_20"] = 29.8
    ultimo["Open"] = 29.7
    ultimo["High"] = 29.8
    ultimo["Low"] = 28.0
    ultimo["Close"] = 28.2
    ultimo["donchian_low_20"] = 29.8
    ultimo["bb_lower"] = 29.0
    ultimo["clv"] = -0.78
    ultimo["adx"] = 30.0
    ultimo["roc_10"] = -6.0
    return df, ultimo, penult, dict(preco=28.2, vol_med=10_000_000.0, volume=20_000_000.0)


def _cenario_tendencia_estrutural_baixa():
    """Tendência estrutural baixista (B28) com preço em suporte 20D e Bollinger inferior."""
    df = calcular_indicadores(_df_diario(np.linspace(35.0, 28.0, 50)))
    df["obv"] = np.linspace(1_000_000.0, 0.0, len(df))
    ultimo = df.iloc[-1].copy()
    penult = df.iloc[-2].copy()
    penult["suporte_20"] = 27.5
    penult["Close"] = 28.0
    ultimo["Open"] = 28.0
    ultimo["High"] = 28.1
    ultimo["Low"] = 27.0
    ultimo["Close"] = 27.1
    ultimo["rsi"] = 42.0
    ultimo["stoch_k"] = 35.0
    ultimo["ema9"] = 28.5
    ultimo["ema21"] = 29.0
    ultimo["ema50"] = 30.0
    ultimo["ema200"] = 31.0
    ultimo["supertrend_dir"] = -1
    ultimo["clv"] = -0.82
    ultimo["adx"] = 24.0
    ultimo["bb_lower"] = 27.4
    return df, ultimo, penult, dict(preco=27.1, vol_med=10_000_000.0, volume=10_000_000.0)


def _rodar(monkeypatch, modo: str, cenario) -> dict:
    monkeypatch.setitem(core_engine.CONFIG, "gatilhos_v3_mode", modo)
    df, ultimo, penult, kw = cenario()
    return _avaliar_gatilhos(df, ultimo, penult, **kw)


def _pontos_v3(ids: list[str]) -> int:
    return sum(GATILHOS[g]["pontos"] for g in ids if g in V3_IDS)


def _pontos(ids: list[str]) -> int:
    return sum(GATILHOS[g]["pontos"] for g in ids)


# ── Configuração ──────────────────────────────────────────────────────────

def test_gatilhos_v3_mode_default_e_ativo():
    assert MotorSettings().gatilhos_v3_mode == "ativo"
    assert core_engine.CONFIG.get("gatilhos_v3_mode") == "ativo"


def test_gatilhos_v3_mode_rejeita_valor_invalido():
    with pytest.raises(ValidationError):
        MotorSettings(gatilhos_v3_mode="ligado")


# ── Shadow (opcional via env/config) ─────────────────────────────────────

def test_shadow_g24_nao_pontua_nem_suprime_b3_b11(monkeypatch):
    """Em modo shadow explícito, G24 não pontua e B3/B11 não são suprimidos."""
    gat = _rodar(monkeypatch, "shadow", _cenario_rompimento_alta)

    assert "G24" not in gat["ids_alta"]
    assert not any("Donchian" in s for s in gat["sinais_alta"])
    # Sem supressão: resistência 20D e Bollinger superior voltam a disparar
    assert "B3" in gat["ids_baixa"]
    assert "B11" in gat["ids_baixa"]
    # Score = só os gatilhos das listas principais (nenhum ponto v3)
    assert gat["score_alta"] == _pontos(gat["ids_alta"])
    assert gat["score_baixa"] == _pontos(gat["ids_baixa"])
    # Telemetria shadow (vira gatilhos_v2_ids/gatilhos_v2 no sinal persistido)
    assert "G24" in gat["v2"]["ids_alta_v2"]
    assert any("Donchian" in s for s in gat["v2"]["sinais_alta_v2"])
    assert len(gat["v2"]["ids_alta_v2"]) == len(gat["v2"]["sinais_alta_v2"])


def test_shadow_score_alta_e_o_ativo_sem_os_pontos_v3(monkeypatch):
    ativo = _rodar(monkeypatch, "ativo", _cenario_rompimento_alta)
    shadow = _rodar(monkeypatch, "shadow", _cenario_rompimento_alta)

    assert "G24" in ativo["ids_alta"]
    pts_v3 = _pontos_v3(ativo["ids_alta"])
    assert pts_v3 >= 4
    assert shadow["score_alta"] == ativo["score_alta"] - pts_v3
    # Os contra-sinais suprimidos no ativo voltam a pontuar no lado baixa
    assert shadow["score_baixa"] == ativo["score_baixa"] + GATILHOS["B3"]["pontos"] + GATILHOS["B11"]["pontos"]
    # Todos os v3 disparados no ativo aparecem na telemetria shadow
    v3_ativo = [g for g in ativo["ids_alta"] if g in V3_IDS]
    assert [g for g in shadow["v2"]["ids_alta_v2"] if g in V3_IDS] == v3_ativo
    assert not V3_IDS & set(shadow["ids_alta"] + shadow["ids_baixa"])


def test_shadow_b24_nao_suprime_g3_g8_e_vai_para_telemetria(monkeypatch):
    gat = _rodar(monkeypatch, "shadow", _cenario_rompimento_baixa)

    assert "B24" not in gat["ids_baixa"]
    assert "B24" in gat["v2"]["ids_baixa_v2"]
    assert "G3" in gat["ids_alta"]
    assert "G8" in gat["ids_alta"]
    assert gat["score_baixa"] == _pontos(gat["ids_baixa"])


def test_shadow_b28_nao_pontua_e_nao_suprime_g3_g8(monkeypatch):
    ativo = _rodar(monkeypatch, "ativo", _cenario_tendencia_estrutural_baixa)
    shadow = _rodar(monkeypatch, "shadow", _cenario_tendencia_estrutural_baixa)

    assert "B28" in ativo["ids_baixa"]
    assert "B28" not in shadow["ids_baixa"]
    assert "B28" in shadow["v2"]["ids_baixa_v2"]
    assert any("Tendência estrutural" in s for s in shadow["v2"]["sinais_baixa_v2"])
    assert shadow["score_baixa"] == ativo["score_baixa"] - _pontos_v3(ativo["ids_baixa"])
    assert "G3" in shadow["ids_alta"]
    assert "G8" in shadow["ids_alta"]


def test_shadow_com_matriz_v2_ativa_nao_vaza_v3_para_listas_principais(monkeypatch):
    """matriz_v2 ativo mescla ids_*_v2 nas listas principais — os v3 em shadow
    (que vivem na telemetria v2) não podem pegar carona nessa mescla."""
    monkeypatch.setitem(core_engine.CONFIG, "matriz_v2_gatilhos_mode", "ativo")
    gat = _rodar(monkeypatch, "shadow", _cenario_rompimento_alta)

    assert "G24" in gat["v2"]["ids_alta_v2"]
    assert not V3_IDS & set(gat["ids_alta"] + gat["ids_baixa"])
    assert not any("Donchian" in s for s in gat["sinais_alta"])


# ── Ativo (comportamento de db05cc2/67f554c) ─────────────────────────────

def test_ativo_g24_pontua_suprime_e_fica_fora_da_telemetria_v2(monkeypatch):
    gat = _rodar(monkeypatch, "ativo", _cenario_rompimento_alta)

    assert "G24" in gat["ids_alta"]
    assert "B3" not in gat["ids_baixa"]
    assert "B11" not in gat["ids_baixa"]
    assert gat["score_alta"] == _pontos(gat["ids_alta"])
    assert "G24" not in gat["v2"]["ids_alta_v2"]


def test_ativo_b28_suprime_g3_g8(monkeypatch):
    gat = _rodar(monkeypatch, "ativo", _cenario_tendencia_estrutural_baixa)

    assert "B28" in gat["ids_baixa"]
    assert "G3" not in gat["ids_alta"]
    assert "G8" not in gat["ids_alta"]


# ── Consumidores informativos: setup operacional (filtro/card) ───────────

def test_setup_operacional_usa_gatilhos_v3_em_shadow():
    romp = classificar_setup_e_gestao({
        "tipo_sinal": "CALL", "moneyness": "ATM",
        "gatilhos_ids": ["G5"], "gatilhos_v2_ids": ["G17", "G24"],
        "preco_acao": 40.0, "preco_tela": 2.40, "dte": 25,
    })
    assert romp["setup_operacional"] == "ROMPIMENTO_DONCHIAN"

    estrutural = classificar_setup_e_gestao({
        "tipo_sinal": "PUT", "moneyness": "ATM",
        "gatilhos_ids": ["B8"], "gatilhos_v2_ids": ["B28"],
        "preco_acao": 31.21, "preco_tela": 2.14, "dte": 25,
    })
    assert estrutural["setup_operacional"] == "TENDENCIA_ESTRUTURAL"


# ── Ponta a ponta: analisar_ativo ─────────────────────────────────────────

def _df_com_rompimento_alta() -> pd.DataFrame:
    """Seed 0 (CALL de caracterização) com o último candle armando o G24."""
    from tests.test_core_engine import _make_df

    df = _make_df(0)
    i = df.index[-1]
    close = float(df.at[i, "Close"])
    df.at[i, "donchian_high_20"] = close - 0.10
    df.at[i, "Open"] = close - 0.05
    df.at[i, "Volume"] = 2.0 * float(df.at[i, "vol_media_20"])
    df.at[i, "clv"] = 0.50
    df.at[i, "adx"] = 25.0
    df.at[i, "roc_10"] = 1.0
    return df


def _analisar(monkeypatch, modo: str) -> dict:
    from tests.test_core_engine import _relax_and_mock

    _relax_and_mock(monkeypatch)
    monkeypatch.setitem(core_engine.CONFIG, "gatilhos_v3_mode", modo)
    sinal = core_engine.analisar_ativo(
        "TESTE3", "Teste SA", df_provided=_df_com_rompimento_alta(), indicators_calculated=True,
    )
    assert sinal is not None
    return sinal


def test_analisar_ativo_shadow_registra_g24_na_telemetria_sem_pontuar(monkeypatch):
    ativo = _analisar(monkeypatch, "ativo")
    shadow = _analisar(monkeypatch, "shadow")

    assert ativo["tipo_sinal"] == shadow["tipo_sinal"] == "CALL"
    assert "G24" in ativo["gatilhos_ids"]
    assert shadow["score"] == ativo["score"] - _pontos_v3(ativo["gatilhos_ids"])

    # Fora dos gatilhos do sinal (Telegram/card) e das famílias/classe
    assert "G24" not in shadow["gatilhos_ids"]
    assert not any("Donchian" in g for g in shadow["gatilhos"])
    # Na telemetria shadow persistida (signals.gatilhos_v2_ids / gatilhos_v2)
    assert "G24" in shadow["gatilhos_v2_ids"]
    assert any("Donchian" in g for g in shadow["gatilhos_v2"])
    assert shadow["score_v2_extra"] == ativo["score_v2_extra"]
    # Setup operacional (filtro "Setup" e selo do card) preservado
    assert shadow["setup_operacional"] == ativo["setup_operacional"] == "ROMPIMENTO_DONCHIAN"


# ── Calibração BPACL57: G29/B29 (Ignição), G27 OBV+CLV e guarda B28 ──────

def test_g29_ignicao_momentum_captura_virada_e_suprime_b3_b11():
    """Espelha a virada de BPAC11 (25-26/11): candle forte de alta (+5.9%, CLV +0.86,
    MACD cruzando zero e OBV comprador) dispara G29 e impede contra-sinal B3/B11."""
    df = calcular_indicadores(_df_diario(np.linspace(56.0, 50.0, 50)))
    df["obv"] = np.linspace(0.0, 1_000_000.0, len(df))
    ultimo = df.iloc[-1].copy()
    penult = df.iloc[-2].copy()
    penult["Close"] = 50.0
    penult["macd_diff"] = -0.31
    penult["resistencia_20"] = 53.5
    penult["vwap"] = 52.0
    ultimo["Open"] = 50.43
    ultimo["High"] = 53.17
    ultimo["Low"] = 50.02
    ultimo["Close"] = 52.95
    ultimo["ema9"] = 52.05
    ultimo["ema21"] = 52.50
    ultimo["vwap"] = 52.10
    ultimo["cmf"] = -0.10  # CMF com lag de 20d ainda negativo
    ultimo["macd_diff"] = 0.05
    ultimo["rsi"] = 46.5
    ultimo["clv"] = 0.86
    ultimo["bb_upper"] = 53.0

    gat = _avaliar_gatilhos(df, ultimo, penult, preco=52.95, vol_med=10_000_000.0, volume=12_000_000.0)
    assert "G29" in gat["ids_alta"]
    assert "G27" in gat["ids_alta"]  # VWAP validado por OBV + CLV mesmo com CMF defasado
    assert "B3" not in gat["ids_baixa"]
    assert "B11" not in gat["ids_baixa"]

    setup = classificar_setup_e_gestao({
        "tipo_sinal": "CALL", "moneyness": "OTM",
        "gatilhos_ids": gat["ids_alta"], "gatilhos_v2_ids": [],
        "preco_acao": 52.95, "preco_tela": 1.90, "dte": 16,
    })
    assert setup["setup_operacional"] == "IGNICAO_MOMENTUM"


def test_b28_nao_dispara_em_exaustao_extrema_ou_fechamento_positivo():
    """Evita vender fundo (como BPAC11 em 18/11-24/11 com StochK<20 ou Close>prev)."""
    df, ultimo, penult, kw = _cenario_tendencia_estrutural_baixa()
    ultimo["stoch_k"] = 5.0  # exaustão extrema
    gat = _avaliar_gatilhos(df, ultimo, penult, **kw)
    assert "B28" not in gat["ids_baixa"]

    df2, ultimo2, penult2, kw2 = _cenario_tendencia_estrutural_baixa()
    penult2["Close"] = 26.5  # candle fechou acima do pregão anterior (27.1 > 26.5)
    gat2 = _avaliar_gatilhos(df2, ultimo2, penult2, **kw2)
    assert "B28" not in gat2["ids_baixa"]
