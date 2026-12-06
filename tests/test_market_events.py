"""Testes do endpoint GET /market/events (balanços e datas-ex automáticos)."""
from datetime import date, timedelta
from unittest.mock import MagicMock, patch

from backend.api.routers import market


def test_fetch_corporate_events_parses_earnings_and_ex_dividend():
    market._EVENTS_CACHE.clear()
    earnings_dt = date.today() + timedelta(days=12)
    ex_div_dt = date.today() + timedelta(days=20)

    fake_ticker = MagicMock()
    fake_ticker.calendar = {
        "Earnings Date": [earnings_dt],
        "Ex-Dividend Date": ex_div_dt,
    }
    fake_ticker.info = {"dividendYield": 0.115}

    with patch("yfinance.Ticker", return_value=fake_ticker):
        events = market._fetch_corporate_events_for_ticker("PETR4")

    assert len(events) == 2
    by_kind = {e["kind"]: e for e in events}
    assert by_kind["balanco"]["date"] == earnings_dt.isoformat()
    assert by_kind["balanco"]["impact"] == "critico"
    assert by_kind["dividendo"]["date"] == ex_div_dt.isoformat()
    assert by_kind["dividendo"]["dividend_yield_pct"] == 11.5


def test_get_corporate_events_endpoint_returns_sorted_and_failsafe():
    market._EVENTS_CACHE.clear()
    dt1 = date.today() + timedelta(days=5)
    dt2 = date.today() + timedelta(days=15)

    def _side_effect(sym: str):
        m = MagicMock()
        if sym == "VALE3.SA":
            m.calendar = {"Earnings Date": [dt1]}
            m.info = {}
        else:
            m.calendar = {"Earnings Date": [dt2]}
            m.info = {}
        return m

    with patch("yfinance.Ticker", side_effect=_side_effect):
        res = market.get_corporate_events(tickers="PETR4,VALE3")

    assert res["tickers_checked"] == 2
    assert len(res["events"]) == 2
    assert res["events"][0]["ticker"] == "VALE3"
    assert res["events"][1]["ticker"] == "PETR4"
