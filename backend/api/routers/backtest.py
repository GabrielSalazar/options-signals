"""Endpoints de backtest histórico de sinais (prêmio teórico Black-Scholes)."""
import re
from datetime import datetime

from fastapi import APIRouter
from pydantic import BaseModel, field_validator

from backend.core.config import ATIVOS_B3
from backend.core.constants import BACKTEST_INITIAL_EQUITY

router = APIRouter(tags=["Backtest"])


class BacktestParams(BaseModel):
    ticker: str
    start_date: str = "2024-01-01"
    end_date: str = ""

    @field_validator("ticker")
    @classmethod
    def validate_ticker(cls, v: str) -> str:
        v = v.upper().replace(".SA", "")
        if not re.match(r"^[A-Z]{4,5}[0-9]{1,2}$", v):
            raise ValueError("Ticker inválido — use formato B3 (ex: PETR4, VALE3)")
        return v


@router.get("/backtest/strategies")
def backtest_strategies():
    return {"strategies": ["momentum", "reversao", "breakout"]}


@router.post("/backtest/run")
def backtest_run(params: BacktestParams):
    from backend.services.backtest import rodar_backtest

    ticker_raw = params.ticker
    ticker = ticker_raw + ".SA"
    nome = ATIVOS_B3.get(ticker, ticker_raw)
    start = params.start_date
    end = params.end_date or datetime.now().strftime("%Y-%m-%d")

    sinais = rodar_backtest(ticker, nome, start, end)

    # Serialize pandas Timestamps
    for s in sinais:
        if "data_sinal" in s and hasattr(s["data_sinal"], "isoformat"):
            s["data_sinal"] = s["data_sinal"].isoformat()

    total = len(sinais)
    if total == 0:
        return {"sinais": 0, "metrics": None, "equity_curve": [], "data": []}

    wins = sum(1 for s in sinais if s.get("hit_alvo1"))
    win_rate = wins / total

    # Curva de patrimônio — alocação de 10% por operação usando o retorno efetivo
    # no encerramento (alvo, stop ou fim do horizonte). Sem fabricar ganho com pico intra-trade.
    equity = BACKTEST_INITIAL_EQUITY
    equity_curve = [round(equity, 2)]
    trade_returns: list[float] = []
    for s in sinais:
        if "retorno_final" in s and s["retorno_final"] is not None:
            ret_op = max(-1.0, float(s["retorno_final"]))
        elif s.get("hit_alvo1"):
            ret_op = max(-1.0, float(s.get("max_return", 0.0)))
        elif s.get("hit_stop"):
            ret_op = -0.30
        else:
            ret_op = 0.0
        r = ret_op * 0.10
        trade_returns.append(r)
        equity *= 1 + r
        equity_curve.append(round(equity, 2))

    total_return_pct = (equity_curve[-1] / equity_curve[0] - 1) * 100

    peak = equity_curve[0]
    max_dd = 0.0
    for e in equity_curve:
        if e > peak:
            peak = e
        dd = (peak - e) / peak if peak > 0 else 0.0
        if dd > max_dd:
            max_dd = dd

    # Expectância em R$ por operação sobre o capital inicial (10% alocado = R$ 1.000/operação).
    # Sharpe/Sortino/Calmar foram removidos: anualizar retornos por operação com sqrt(252)
    # mistura horizonte de trade com retornos diários e gera distorções matemáticas.
    if len(trade_returns) > 1:
        mean_r = sum(trade_returns) / len(trade_returns)
        expectancy_brl = round(mean_r * BACKTEST_INITIAL_EQUITY, 2)
    else:
        expectancy_brl = 0.0

    return {
        "sinais": total,
        "metrics": {
            "win_rate": round(win_rate * 100, 1),
            "total_return": round(total_return_pct, 1),
            "max_drawdown": round(max_dd * 100, 1),
            "expectancy": expectancy_brl,
            "trades": total,
        },
        "equity_curve": equity_curve,
        "data": sinais,
    }
