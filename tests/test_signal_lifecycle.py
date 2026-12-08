"""Testes do motor de ciclo de vida automático dos sinais (Fase 3)."""
from datetime import date
from unittest.mock import MagicMock

import backend.services.signal_lifecycle as sl
from backend.services.signal_lifecycle import (
    evaluate_signal_lifecycle,
    refresh_signals_lifecycle,
)


def _base_signal(**overrides):
    base = {
        "id": "sig-1",
        "ticker": "PETR4",
        "tipo_sinal": "CALL",
        "preco_acao": 37.50,
        "strike_ref": 39.00,
        "hv_20d": 32.0,
        "dte": 20,
        "mes_venc": 6,
        "ano_venc": 2026,
        "vencimento_data": "2026-06-19",
        "premio_est": 0.50,
        "preco_tela": 0.50,
        "alvo1": 0.75,
        "alvo2": 1.10,
        "stop": 0.30,
        "timestamp": "2026-06-01T13:30:00+00:00",
    }
    base.update(overrides)
    return base


def test_lifecycle_active_within_bounds():
    res = evaluate_signal_lifecycle(_base_signal(), premio_atual=0.60, hoje=date(2026, 6, 1))
    assert res["lifecycle_status"] == "ACTIVE"
    assert res["resultado_final_pct"] == 20.0


def test_lifecycle_target_1_and_target_2():
    r1 = evaluate_signal_lifecycle(_base_signal(), premio_atual=0.80, hoje=date(2026, 6, 5))
    assert r1["lifecycle_status"] == "TARGET_1"
    assert r1["resultado_final_pct"] == 60.0

    r2 = evaluate_signal_lifecycle(_base_signal(), premio_atual=1.25, hoje=date(2026, 6, 8))
    assert r2["lifecycle_status"] == "TARGET_2"
    assert r2["resultado_final_pct"] == 150.0


def test_lifecycle_stopped():
    res = evaluate_signal_lifecycle(_base_signal(), premio_atual=0.25, hoje=date(2026, 6, 4))
    assert res["lifecycle_status"] == "STOPPED"
    assert res["resultado_final_pct"] == -50.0


def test_lifecycle_expired_after_vencimento():
    res = evaluate_signal_lifecycle(_base_signal(), premio_atual=0.40, hoje=date(2026, 6, 22))
    assert res["lifecycle_status"] == "EXPIRED"
    assert res["resultado_final_pct"] == -20.0


def test_lifecycle_estimates_via_bs_from_spot():
    # Spot subiu muito acima do strike (45 vs 39) -> prêmio BS > alvo2 (1.10)
    res = evaluate_signal_lifecycle(_base_signal(), spot_atual=45.0, hoje=date(2026, 6, 5))
    assert res["lifecycle_status"] == "TARGET_2"
    assert res["premio_atual"] is not None and res["premio_atual"] > 5.0


def test_refresh_without_supabase_is_failsafe(monkeypatch):
    monkeypatch.setattr(sl, "get_supabase", lambda: None)
    out = refresh_signals_lifecycle()
    assert out["evaluated"] == 0
    assert out["schema_ready"] is False


def _mock_supabase(rows):
    mock_sb = MagicMock()
    (
        mock_sb.table.return_value
        .select.return_value
        .gte.return_value
        .order.return_value
        .limit.return_value
        .execute.return_value
    ) = MagicMock(data=rows)
    return mock_sb


def test_refresh_updates_supabase_rows(monkeypatch):
    mock_sb = _mock_supabase([_base_signal()])

    monkeypatch.setattr(sl, "get_supabase", lambda: mock_sb)
    monkeypatch.setattr(
        sl, "_fetch_spot_history", lambda tickers, days: {"PETR4": [(date(2026, 6, 5), 44.0)]}
    )

    out = refresh_signals_lifecycle(days=30, dry_run=False, hoje=date(2026, 6, 5))
    assert out["evaluated"] == 1
    assert out["updated"] == 1
    assert out["schema_ready"] is True
    assert out["by_status"]["TARGET_2"] == 1


# ── C1: prêmio estimado calibrado no prêmio de entrada (sem resultado fantasma) ──

def test_spot_parado_no_dia_da_entrada_nao_gera_resultado_fantasma():
    # Antes: entrada = book (0,50) × avaliação = BS(iv_mercado ou HV) → TARGET_2 +209% com spot parado.
    for vol in ({"iv_mercado": 45.0}, {"iv_mercado": 25.0}, {"iv_mercado": None, "hv_20d": 60.0}):
        res = evaluate_signal_lifecycle(_base_signal(**vol), spot_atual=37.50, hoje=date(2026, 6, 1))
        assert res["lifecycle_status"] == "ACTIVE", vol
        assert abs(res["resultado_final_pct"]) < 1.0, vol


def test_spot_parado_com_o_tempo_perde_valor_por_theta():
    res = evaluate_signal_lifecycle(_base_signal(iv_mercado=45.0), spot_atual=37.50, hoje=date(2026, 6, 10))
    assert res["resultado_final_pct"] < 0


def test_sem_spot_de_entrada_nao_estima_premio():
    res = evaluate_signal_lifecycle(_base_signal(preco_acao=None), spot_atual=45.0, hoje=date(2026, 6, 5))
    assert res["lifecycle_status"] == "ACTIVE"
    assert res["premio_atual"] is None
    assert res["resultado_final_pct"] is None


# ── A4: máquina de estados monotônica ──

def test_target_1_nao_regride_para_ativo_ou_stop():
    sig = _base_signal(lifecycle_status="TARGET_1", resultado_final_pct=60.0)
    for premio in (0.60, 0.25):
        res = evaluate_signal_lifecycle(sig, premio_atual=premio, hoje=date(2026, 6, 10))
        assert res["lifecycle_status"] == "TARGET_1"
        assert res["resultado_final_pct"] == 60.0


def test_target_1_evolui_para_target_2():
    sig = _base_signal(lifecycle_status="TARGET_1", resultado_final_pct=60.0)
    res = evaluate_signal_lifecycle(sig, premio_atual=1.25, hoje=date(2026, 6, 10))
    assert res["lifecycle_status"] == "TARGET_2"
    assert res["resultado_final_pct"] == 150.0


def test_estado_final_nunca_muda():
    sig = _base_signal(lifecycle_status="STOPPED", resultado_final_pct=-50.0)
    res = evaluate_signal_lifecycle(sig, premio_atual=1.25, hoje=date(2026, 6, 10))
    assert res["lifecycle_status"] == "STOPPED"
    assert res["resultado_final_pct"] == -50.0


def test_refresh_avalia_vencido_pelo_spot_do_dia_do_vencimento(monkeypatch):
    # Spot 40,20 no vencimento (19/06) → intrínseco 1,20 ≥ alvo2. Depois do vencimento o
    # spot caiu para 39,00, mas isso não pode mais mudar o resultado do sinal.
    mock_sb = _mock_supabase([_base_signal()])
    monkeypatch.setattr(sl, "get_supabase", lambda: mock_sb)
    monkeypatch.setattr(sl, "_fetch_spot_history", lambda tickers, days: {
        "PETR4": [(date(2026, 6, 18), 39.5), (date(2026, 6, 19), 40.2), (date(2026, 6, 26), 39.0)],
    })

    out = refresh_signals_lifecycle(days=30, hoje=date(2026, 6, 29))

    assert out["by_status"] == {"TARGET_2": 1}
    payload = mock_sb.table.return_value.update.call_args[0][0]
    assert payload["lifecycle_status"] == "TARGET_2"
    assert payload["resultado_final_pct"] == 140.0


def test_refresh_nao_regrava_linha_sem_mudanca(monkeypatch):
    mock_sb = _mock_supabase([_base_signal(lifecycle_status="TARGET_1", resultado_final_pct=60.0)])
    monkeypatch.setattr(sl, "get_supabase", lambda: mock_sb)
    monkeypatch.setattr(sl, "_fetch_spot_history", lambda tickers, days: {"PETR4": [(date(2026, 6, 10), 38.0)]})

    out = refresh_signals_lifecycle(days=30, hoje=date(2026, 6, 10))

    assert out["evaluated"] == 1
    assert out["updated"] == 0
    mock_sb.table.return_value.update.assert_not_called()


def test_fetch_spot_history_le_fechamentos_do_yfinance(monkeypatch):
    import sys
    import types

    import pandas as pd

    idx = pd.to_datetime(["2026-06-18", "2026-06-19"])
    cols = pd.MultiIndex.from_product([["PETR4.SA", "VALE3.SA"], ["Close"]])
    df = pd.DataFrame([[39.5, 60.0], [40.2, float("nan")]], index=idx, columns=cols)
    monkeypatch.setitem(sys.modules, "yfinance", types.SimpleNamespace(download=lambda *a, **k: df))

    hist = sl._fetch_spot_history(["PETR4", "VALE3"], days=30)

    assert hist["PETR4"] == [(date(2026, 6, 18), 39.5), (date(2026, 6, 19), 40.2)]
    assert hist["VALE3"] == [(date(2026, 6, 18), 60.0)]


def test_no_dia_do_vencimento_nao_finaliza_com_preco_intradiario():
    # Às 12:15 do vencimento a call OTM tem intrínseco 0, mas o ativo ainda pode subir até o
    # fechamento: STOPPED (final) seria irreversível. Avalia no dia seguinte pelo fechamento.
    res = evaluate_signal_lifecycle(_base_signal(), spot_atual=37.0, hoje=date(2026, 6, 19))
    assert res["lifecycle_status"] == "ACTIVE"
    assert res["premio_atual"] is None


def test_refresh_nao_finaliza_vencido_sem_cotacao(monkeypatch):
    # Falha transitória do yfinance não pode gravar EXPIRED (final) com resultado nulo.
    mock_sb = _mock_supabase([_base_signal()])
    monkeypatch.setattr(sl, "get_supabase", lambda: mock_sb)
    monkeypatch.setattr(sl, "_fetch_spot_history", lambda tickers, days: {})

    out = refresh_signals_lifecycle(days=30, hoje=date(2026, 6, 29))

    assert out["updated"] == 0
    mock_sb.table.return_value.update.assert_not_called()


def test_fetch_spot_history_usa_fechamento_sem_ajuste_de_proventos(monkeypatch):
    # auto_adjust=True reescreve fechamentos passados após um ex-dividendo.
    import sys
    import types

    import pandas as pd

    calls = {}

    def fake_download(*a, **k):
        calls.update(k)
        idx = pd.to_datetime(["2026-06-19"])
        return pd.DataFrame({("PETR4.SA", "Close"): [40.2]}, index=idx)

    monkeypatch.setitem(sys.modules, "yfinance", types.SimpleNamespace(download=fake_download))
    sl._fetch_spot_history(["PETR4"], days=30)
    assert calls.get("auto_adjust") is False
