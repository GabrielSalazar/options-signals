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


def test_refresh_updates_supabase_rows(monkeypatch):
    mock_sb = MagicMock()
    (
        mock_sb.table.return_value
        .select.return_value
        .gte.return_value
        .order.return_value
        .limit.return_value
        .execute.return_value
    ) = MagicMock(data=[_base_signal()])

    monkeypatch.setattr(sl, "get_supabase", lambda: mock_sb)
    monkeypatch.setattr(sl, "_fetch_latest_spots", lambda tickers: {"PETR4": 44.0})

    out = refresh_signals_lifecycle(days=30, dry_run=False)
    assert out["evaluated"] == 1
    assert out["updated"] == 1
    assert out["schema_ready"] is True
    assert out["by_status"]["TARGET_2"] == 1
