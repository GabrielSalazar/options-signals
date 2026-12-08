"""Testes unitários do módulo de moneyness (ITM, ATM, OTM) e seleção híbrida."""
import logging

import pytest

from backend.domain import moneyness as moneyness_mod
from backend.domain.moneyness import (
    CONFIG_MONEYNESS,
    MONEYNESS_MODOS,
    calcular_strike_teorico,
    classificar_moneyness_real,
    selecionar_melhor_opcao_por_moneyness,
    validar_moneyness,
)


def test_validar_moneyness_aceita_modos_e_normaliza():
    assert MONEYNESS_MODOS == ("ITM", "ATM", "OTM")
    assert validar_moneyness(None) == "OTM"
    assert validar_moneyness("itm") == "ITM"
    assert validar_moneyness(" Atm ") == "ATM"
    assert validar_moneyness("OTM") == "OTM"


def test_validar_moneyness_invalido_levanta_value_error():
    with pytest.raises(ValueError, match="moneyness inválido"):
        validar_moneyness("DEEP_ITM")


def test_config_otm_delega_para_config_global():
    cfg_otm = CONFIG_MONEYNESS["OTM"]
    assert cfg_otm.delta_min is None
    assert cfg_otm.delta_max is None
    assert cfg_otm.alvo1_pct is None
    assert cfg_otm.stop_pct is None


def test_config_atm_e_itm_calibrados_corretamente():
    atm = CONFIG_MONEYNESS["ATM"]
    itm = CONFIG_MONEYNESS["ITM"]
    assert atm.delta_min < atm.delta_alvo < atm.delta_max
    assert itm.delta_min < itm.delta_alvo < itm.delta_max
    assert itm.delta_alvo > atm.delta_alvo
    # ITM tem stop mais curto e alvos menores que ATM (menor alavancagem %)
    assert abs(itm.stop_pct) < abs(atm.stop_pct)
    assert itm.alvo2_pct < atm.alvo2_pct


def test_calcular_strike_teorico_call_e_put():
    # CALL: ITM < spot, ATM == spot, OTM > spot
    assert calcular_strike_teorico(40.0, "CALL", "ITM", 0.06) == (38.4, -0.04)
    assert calcular_strike_teorico(40.0, "CALL", "ATM", 0.06) == (40.0, 0.0)
    assert calcular_strike_teorico(40.0, "CALL", "OTM", 0.06) == (42.4, 0.06)

    # PUT: ITM > spot, ATM == spot, OTM < spot
    assert calcular_strike_teorico(40.0, "PUT", "ITM", 0.06) == (41.6, -0.04)
    assert calcular_strike_teorico(40.0, "PUT", "ATM", 0.06) == (40.0, 0.0)
    assert calcular_strike_teorico(40.0, "PUT", "OTM", 0.06) == (37.6, 0.06)


def test_classificar_moneyness_real_call_e_put():
    assert classificar_moneyness_real(40.0, 38.0, "CALL") == ("ITM", pytest.approx(-0.05))
    assert classificar_moneyness_real(40.0, 40.2, "CALL") == ("ATM", pytest.approx(0.005))
    assert classificar_moneyness_real(40.0, 42.4, "CALL") == ("OTM", pytest.approx(0.06))

    assert classificar_moneyness_real(40.0, 42.0, "PUT") == ("ITM", pytest.approx(-0.05))
    assert classificar_moneyness_real(40.0, 39.8, "PUT") == ("ATM", pytest.approx(0.005))
    assert classificar_moneyness_real(40.0, 37.6, "PUT") == ("OTM", pytest.approx(0.06))


def test_selecionar_melhor_opcao_escolhe_por_delta_na_grade_real():
    # PETR4 a R$ 40,00, CALL, 21 dias úteis, HV 35%, Selic 12%
    # Grade real com opções ITM (K=37), ATM (K=40) e OTM (K=43)
    candidatos = [
        {"ticker_opcao": "PETRA370", "strike_real": 37.0, "preco_tela": 3.80, "num_negocios": 50},
        {"ticker_opcao": "PETRA400", "strike_real": 40.0, "preco_tela": 1.65, "num_negocios": 200},
        {"ticker_opcao": "PETRA430", "strike_real": 43.0, "preco_tela": 0.50, "num_negocios": 150},
    ]

    itm = selecionar_melhor_opcao_por_moneyness(
        candidatos, preco=40.0, tipo_sinal="CALL", moneyness="ITM",
        dte=21, hv_20d=0.35, r=0.12, strike_teorico=38.0,
    )
    atm = selecionar_melhor_opcao_por_moneyness(
        candidatos, preco=40.0, tipo_sinal="CALL", moneyness="ATM",
        dte=21, hv_20d=0.35, r=0.12, strike_teorico=40.0,
    )
    otm = selecionar_melhor_opcao_por_moneyness(
        candidatos, preco=40.0, tipo_sinal="CALL", moneyness="OTM",
        dte=21, hv_20d=0.35, r=0.12, strike_teorico=42.4,
    )

    assert itm["ticker_opcao"] == "PETRA370"
    assert atm["ticker_opcao"] == "PETRA400"
    assert otm["ticker_opcao"] == "PETRA430"


def test_selecionar_melhor_opcao_put_escolhe_lado_correto():
    candidatos = [
        {"ticker_opcao": "PETRM370", "strike_real": 37.0, "preco_tela": 0.45, "num_negocios": 80},
        {"ticker_opcao": "PETRM400", "strike_real": 40.0, "preco_tela": 1.40, "num_negocios": 150},
        {"ticker_opcao": "PETRM430", "strike_real": 43.0, "preco_tela": 3.60, "num_negocios": 60},
    ]

    itm_put = selecionar_melhor_opcao_por_moneyness(
        candidatos, preco=40.0, tipo_sinal="PUT", moneyness="ITM",
        dte=21, hv_20d=0.35, r=0.12, strike_teorico=42.0,
    )
    otm_put = selecionar_melhor_opcao_por_moneyness(
        candidatos, preco=40.0, tipo_sinal="PUT", moneyness="OTM",
        dte=21, hv_20d=0.35, r=0.12, strike_teorico=37.6,
    )

    assert itm_put["ticker_opcao"] == "PETRM430"
    assert otm_put["ticker_opcao"] == "PETRM370"


def test_selecionar_melhor_opcao_fallback_por_distancia_quando_nenhuma_na_faixa_delta():
    # Apenas strikes muito distantes (nenhuma opção com delta ATM ideal)
    candidatos = [
        {"ticker_opcao": "PETRA300", "strike_real": 30.0, "preco_tela": 10.50, "num_negocios": 10},
        {"ticker_opcao": "PETRA410", "strike_real": 41.0, "preco_tela": 1.15, "num_negocios": 30},
    ]
    escolhida = selecionar_melhor_opcao_por_moneyness(
        candidatos, preco=40.0, tipo_sinal="CALL", moneyness="ATM",
        dte=21, hv_20d=0.35, r=0.12, strike_teorico=40.0,
    )
    assert escolhida["ticker_opcao"] == "PETRA410"


def test_selecionar_melhor_opcao_retorna_none_sem_candidatos():
    assert selecionar_melhor_opcao_por_moneyness(
        [], preco=40.0, tipo_sinal="CALL", moneyness="ITM",
        dte=21, hv_20d=0.35, r=0.12, strike_teorico=38.0,
    ) is None


# ── Integração: core_engine + signal_service + API ──────────────────────────

def test_analisar_ativo_atm_e_itm_calibram_strike_stop_e_perfis(monkeypatch):
    from backend.services import core_engine
    from tests.test_core_engine import _make_df, _relax_and_mock

    _relax_and_mock(monkeypatch)
    monkeypatch.setattr(core_engine, "estimar_iv_historica", lambda *a, **k: 0.35)
    df = _make_df(0)
    preco = float(df.iloc[-1]["Close"])

    s_itm = core_engine.analisar_ativo(
        "TESTE3", "Teste SA", df_provided=df, indicators_calculated=True, moneyness="ITM",
    )
    s_atm = core_engine.analisar_ativo(
        "TESTE3", "Teste SA", df_provided=df, indicators_calculated=True, moneyness="ATM",
    )
    s_otm = core_engine.analisar_ativo(
        "TESTE3", "Teste SA", df_provided=df, indicators_calculated=True, moneyness="OTM",
    )

    assert s_itm is not None and s_atm is not None and s_otm is not None
    assert s_itm["moneyness"] == "ITM" and s_itm["stop_pct"] == -20.0
    assert s_atm["moneyness"] == "ATM" and s_atm["stop_pct"] == -30.0
    assert s_otm["moneyness"] == "OTM" and s_otm["stop_pct"] == -43.0
    # Para CALL: strike ITM < spot ≈ ATM < OTM
    assert s_itm["strike_ref"] < preco
    assert s_atm["strike_ref"] == round(preco, 2)
    assert s_otm["strike_ref"] > preco
    # Delta ITM > Delta ATM > Delta OTM
    assert abs(s_itm["greeks"]["delta"]) > abs(s_atm["greeks"]["delta"]) > abs(s_otm["greeks"]["delta"])


def test_scan_single_itm_nao_persiste_nem_notifica_telegram(monkeypatch):
    from backend.services import signal_service as ss

    monkeypatch.setattr(ss, "nome_ativo", lambda t: "Petrobras")
    chamado = {}

    def fake_analisar(t, n, verbose=True, incluir_em_cooldown=False, moneyness="OTM"):
        chamado["moneyness"] = moneyness
        return {"ticker": "PETR4", "moneyness": moneyness, "score": 8}

    monkeypatch.setattr(ss, "analisar_ativo", fake_analisar)
    persistiu = []
    monkeypatch.setattr(ss, "persist_signals", lambda s: persistiu.append(s))
    enviou = []
    monkeypatch.setattr(ss, "enviar_telegram", lambda s: enviou.append(s))

    res = ss.scan_single("PETR4", moneyness="ITM")
    assert res["moneyness"] == "ITM"
    assert chamado["moneyness"] == "ITM"
    assert persistiu == []
    assert enviou == []


def test_api_scan_ticker_e_stream_aceitam_moneyness_e_rejeitam_invalido(monkeypatch):
    import json

    from fastapi.testclient import TestClient

    from backend.api.main import app
    from backend.services import signal_service

    client = TestClient(app)

    capturado = {}

    def fake_scan_single(ticker, moneyness="OTM"):
        capturado["ticker"] = ticker
        capturado["moneyness"] = moneyness
        return {"ticker": ticker, "moneyness": moneyness}

    monkeypatch.setattr(signal_service, "scan_single", fake_scan_single)

    resp = client.post("/signals/scan/PETR4", params={"moneyness": "ATM"})
    assert resp.status_code == 200
    assert resp.json()["sinal"] == {"ticker": "PETR4", "moneyness": "ATM"}
    assert capturado == {"ticker": "PETR4", "moneyness": "ATM"}

    resp_invalido = client.post("/signals/scan/PETR4", params={"moneyness": "DEEP"})
    assert resp_invalido.status_code == 422

    # SSE stream com moneyness=ITM propaga parâmetro e não persiste no banco OTM
    persisted = []
    monkeypatch.setattr(
        "backend.api.routers.scan.analyse_ticker",
        lambda t_sa, nome, incluir_em_cooldown=False, moneyness="OTM": {
            "ticker": t_sa, "moneyness": moneyness,
        },
    )
    monkeypatch.setattr("backend.api.routers.scan.persist_signals", lambda s: persisted.append(s))
    resp_sse = client.get("/signals/scan/stream", params={"tickers": "PETR4", "moneyness": "ITM"})
    assert resp_sse.status_code == 200
    eventos = [
        json.loads(line[len("data: "):])
        for line in resp_sse.text.splitlines()
        if line.startswith("data: ")
    ]
    progress = [e for e in eventos if e["type"] == "progress"]
    assert len(progress) == 1
    assert progress[0]["signal"]["moneyness"] == "ITM"
    assert persisted == []


def test_analisar_ativo_todas_series_e_api_moneyness_all(monkeypatch):
    import json

    from fastapi.testclient import TestClient

    from backend.api.main import app
    from backend.services import core_engine, signal_service
    from tests.test_core_engine import _make_df, _relax_and_mock

    _relax_and_mock(monkeypatch)
    monkeypatch.setattr(core_engine, "estimar_iv_historica", lambda *a, **k: 0.35)
    df = _make_df(0)

    # Default (multi_vencimentos=True) cobre 3 mensais em backtest × OTM/ATM/ITM
    series_multi = core_engine.analisar_ativo_todas_series(
        "TESTE3", "Teste SA", df_provided=df, indicators_calculated=True
    )
    vencs_unicos = sorted({s["vencimento_data"] for s in series_multi})
    assert len(vencs_unicos) == 3
    assert all(s["tipo_vencimento"] == "MENSAL" for s in series_multi)
    assert {s["moneyness"] for s in series_multi} == {"OTM", "ATM", "ITM"}
    # Cada sinal carrega a mini-tabela comparativa ITM/ATM/OTM do mesmo vencimento
    assert [c["moneyness"] for c in series_multi[0]["series_comparativo"]] == ["ITM", "ATM", "OTM"]

    # Modo single-expiration mantém exatamente [OTM, ATM, ITM]
    series_single = core_engine.analisar_ativo_todas_series(
        "TESTE3", "Teste SA", df_provided=df, indicators_calculated=True, multi_vencimentos=False
    )
    assert [s["moneyness"] for s in series_single] == ["OTM", "ATM", "ITM"]

    client = TestClient(app)
    monkeypatch.setattr(
        signal_service,
        "scan_single_all_series",
        lambda t: [{"ticker": t, "moneyness": m} for m in ("OTM", "ATM", "ITM")],
    )
    resp = client.post("/signals/scan/PETR4", params={"moneyness": "ALL"})
    assert resp.status_code == 200
    body = resp.json()
    assert len(body["sinais"]) == 3
    assert body["sinal"]["moneyness"] == "OTM"

    # SSE com moneyness=ALL emite todas as séries/vencimentos e persiste apenas 1 OTM canônico por ticker
    persisted = []
    monkeypatch.setattr(
        "backend.api.routers.scan.analyse_ticker_all_series",
        lambda t_sa, nome, incluir_em_cooldown=False: [
            {"ticker": t_sa, "moneyness": "OTM", "tipo_vencimento": "SEMANAL", "dte": 4},
            {"ticker": t_sa, "moneyness": "OTM", "tipo_vencimento": "MENSAL", "dte": 25},
            {"ticker": t_sa, "moneyness": "ATM", "tipo_vencimento": "MENSAL", "dte": 25},
            {"ticker": t_sa, "moneyness": "ITM", "tipo_vencimento": "MENSAL", "dte": 25},
        ],
    )
    monkeypatch.setattr("backend.api.routers.scan.persist_signals", lambda s: persisted.append(s))
    monkeypatch.setattr("backend.api.routers.scan.notificar_lote", lambda s: None)
    monkeypatch.setattr(signal_service, "update_last_scan", lambda s: None)

    resp_sse = client.get("/signals/scan/stream", params={"tickers": "PETR4", "moneyness": "ALL"})
    assert resp_sse.status_code == 200
    eventos = [
        json.loads(line[len("data: "):])
        for line in resp_sse.text.splitlines()
        if line.startswith("data: ")
    ]
    progress = [e for e in eventos if e["type"] == "progress"]
    assert len(progress) == 1
    assert len(progress[0]["signals"]) == 4
    # Apenas 1 OTM canônico (mensal com DTE >= 15) vai para Supabase/Telegram
    assert len(persisted) == 1
    assert len(persisted[0]) == 1
    assert persisted[0][0]["tipo_vencimento"] == "MENSAL"
    assert persisted[0][0]["dte"] == 25


def test_listar_vencimentos_alvo_semanais_reais_e_3_mensais(monkeypatch):
    from datetime import date

    from backend.services import data_providers as dp

    # Ativo com séries semanais reais na B3 -> 2 semanais + 3 mensais = 5 vencimentos
    reais_com_semanal = [
        {"data": "2026-12-11", "mes": 12, "ano": 2026, "dte": 4, "tipo": "SEMANAL", "codigo_semana": "W2", "origem": "b3"},
        {"data": "2026-12-18", "mes": 12, "ano": 2026, "dte": 9, "tipo": "MENSAL", "codigo_semana": "", "origem": "b3"},
        {"data": "2026-12-23", "mes": 12, "ano": 2026, "dte": 12, "tipo": "SEMANAL", "codigo_semana": "W4", "origem": "b3"},
        {"data": "2026-12-30", "mes": 12, "ano": 2026, "dte": 15, "tipo": "SEMANAL", "codigo_semana": "W5", "origem": "b3"},
        {"data": "2027-01-15", "mes": 1, "ano": 2027, "dte": 25, "tipo": "MENSAL", "codigo_semana": "", "origem": "b3"},
        {"data": "2027-02-19", "mes": 2, "ano": 2027, "dte": 48, "tipo": "MENSAL", "codigo_semana": "", "origem": "b3"},
    ]
    monkeypatch.setattr(dp, "obter_vencimentos_reais", lambda t: reais_com_semanal)
    alvo = dp.listar_vencimentos_alvo("PETR4", hoje=date(2026, 12, 5))
    assert [v["tipo"] for v in alvo].count("SEMANAL") == 2
    assert [v["tipo"] for v in alvo].count("MENSAL") == 3
    assert [v["data"] for v in alvo] == [
        "2026-12-11", "2026-12-18", "2026-12-23", "2027-01-15", "2027-02-19",
    ]

    # Ativo sem opções semanais na B3 -> 0 semanais + 3 mensais (calendário preenche faltantes)
    monkeypatch.setattr(dp, "obter_vencimentos_reais", lambda t: [])
    alvo_sem = dp.listar_vencimentos_alvo("SMALL3", hoje=date(2026, 12, 5))
    assert [v["tipo"] for v in alvo_sem].count("SEMANAL") == 0
    assert len(alvo_sem) == 3
    assert all(v["tipo"] == "MENSAL" for v in alvo_sem)


# ── _delta_candidato: falhas toleradas deixam rastro DEBUG ────────────────

def test_delta_candidato_falha_de_iv_loga_debug_e_usa_iv_de_hv(monkeypatch, caplog):
    def _iv_falha(*a, **k):
        raise RuntimeError("iv sem solução")

    monkeypatch.setattr(moneyness_mod, "implied_volatility", _iv_falha)
    op = {"strike_real": 105.0, "preco_tela": 2.5}

    with caplog.at_level(logging.DEBUG, logger=moneyness_mod.logger.name):
        delta = moneyness_mod._delta_candidato(op, 100.0, "CALL", 20 / 252, 0.35, 0.135)

    assert delta is not None and 0.0 < delta < 1.0
    msgs = [r.getMessage() for r in caplog.records if r.levelno == logging.DEBUG]
    assert any("iv sem solução" in m and "105" in m for m in msgs)


def test_delta_candidato_falha_no_greeks_loga_debug_e_retorna_none(monkeypatch, caplog):
    def _greeks_falha(*a, **k):
        raise ValueError("greeks inválidos")

    monkeypatch.setattr(moneyness_mod, "calculate_greeks", _greeks_falha)
    op = {"strike_real": 105.0, "preco_tela": None}

    with caplog.at_level(logging.DEBUG, logger=moneyness_mod.logger.name):
        delta = moneyness_mod._delta_candidato(op, 100.0, "CALL", 20 / 252, 0.35, 0.135)

    assert delta is None
    assert any("greeks inválidos" in r.getMessage() for r in caplog.records if r.levelno == logging.DEBUG)


def test_otm_resgata_strike_adaptativo_em_regime_de_vol_alta(monkeypatch):
    """Regressão BPACL57 (23/11): com HV elevada (~108%), o strike OTM fixo (+6%)
    ultrapassa delta_max=0.50; o motor deve adaptar o strike pela volatilidade para
    manter o sinal dentro da banda OTM válida em vez de descartá-lo."""
    import pandas as pd

    from backend.services import core_engine as ce

    monkeypatch.setattr(ce, "mes_vencimento_ideal", lambda *a, **k: (12, 2026, 18))
    monkeypatch.setattr(ce, "get_real_options_from_opcoes_net", lambda *a, **k: None)
    monkeypatch.setattr(ce, "listar_opcoes_vencimento", lambda *a, **k: [])
    monkeypatch.setattr(ce, "get_selic_anual", lambda: 0.1425)
    monkeypatch.setattr(ce, "estimar_iv_historica", lambda *a, **k: 1.08)

    df = pd.DataFrame({"Close": [49.76] * 25, "atr": [2.2] * 25})
    est = ce._montar_estrutura_opcao(
        "BPAC11", 49.76, "CALL", df, "1d", verbose=False, is_backtest=True, moneyness="OTM"
    )
    assert est is not None
    assert est["strike_ref"] > 54.0
    assert 0.10 <= abs(est["greeks"]["delta"]) <= 0.50
