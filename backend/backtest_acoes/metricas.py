from __future__ import annotations

import numpy as np
import pandas as pd

from .motor import Resultado


def resumo(res: Resultado, cdi_diario: pd.Series, sementes: int = 500) -> dict:
    p = res.patrimonio
    r = p.pct_change().dropna()
    exc = r - cdi_diario.reindex(r.index).fillna(0)
    anos = len(r) / 252
    cagr = (p.iloc[-1] / p.iloc[0]) ** (1 / anos) - 1
    dd = (p / p.cummax() - 1).min()
    t = res.trades["resultado"]
    ganhos, perdas = t[t > 0], t[t <= 0]
    if len(t):
        base_aloc = res.trades["preco_medio"] * res.trades["quantidade"]
        r_tr = (t / base_aloc.where(base_aloc > 0)).dropna()
        r_ganhos, r_perdas = r_tr[r_tr > 0], r_tr[r_tr <= 0]
        ganho_medio = float(r_ganhos.mean()) if len(r_ganhos) else np.nan
        perda_media = float(r_perdas.mean()) if len(r_perdas) else np.nan
        payoff = (
            float(ganho_medio / -perda_media)
            if (len(r_ganhos) and len(r_perdas) and perda_media < 0)
            else np.nan
        )
        expectativa = float(r_tr.mean()) if len(r_tr) else np.nan
        expectativa_brl = float(t.mean())
    else:
        ganho_medio = perda_media = payoff = expectativa = expectativa_brl = np.nan
    lo, hi = _intervalo_sharpe(exc.values, sementes)
    giro = (res.ordens["quantidade"].abs() * res.ordens["preco"]).sum() / p.mean() / anos
    return {
        "retorno_anual": cagr, "cdi_anual": (1 + cdi_diario.reindex(r.index).fillna(0)).prod() ** (1 / anos) - 1,
        "volatilidade": r.std() * np.sqrt(252), "sharpe": _sharpe(exc.values), "sharpe_ic90": (lo, hi),
        "drawdown_max": dd, "calmar": cagr / -dd if dd < 0 else np.nan, "trades": len(t),
        "acerto": len(ganhos) / len(t) if len(t) else np.nan,
        "fator_lucro": ganhos.sum() / -perdas.sum() if perdas.sum() < 0 else np.nan,
        "expectativa": expectativa, "expectativa_brl": expectativa_brl,
        "ganho_medio": ganho_medio, "perda_media": perda_media, "payoff": payoff,
        "giro_anual": giro, "exposicao_media": res.exposicao.mean(), "custos_totais": res.ordens["custo"].sum(),
    }


def _sharpe(x):
    s = x.std(ddof=1)
    return float(x.mean() / s * np.sqrt(252)) if s > 1e-12 else np.nan


def _intervalo_sharpe(x, n, bloco=20):
    """Bootstrap em blocos: se o intervalo inclui zero, o resultado pode ser sorte."""
    if len(x) < 3 * bloco or not n:
        return (np.nan, np.nan)
    g = np.random.default_rng(0)
    ini = g.integers(0, len(x) - bloco, (n, len(x) // bloco))
    am = x[(ini[..., None] + np.arange(bloco)).reshape(n, -1)]
    s = am.std(axis=1, ddof=1)
    v = np.where(s > 1e-12, am.mean(axis=1) / np.where(s > 0, s, 1) * np.sqrt(252), np.nan)
    return tuple(np.nanquantile(v, [0.05, 0.95])) if np.isfinite(v).any() else (np.nan, np.nan)
