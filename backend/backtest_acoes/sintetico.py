"""Mercado de mentira para testes. NENHUM número gerado aqui diz algo sobre a B3."""
from __future__ import annotations

import numpy as np
import pandas as pd

from .dados.base import Base


def acoes(n_dias=900, n=30, semente=1, inicio="2022-01-03") -> pd.DataFrame:
    g = np.random.default_rng(semente)
    datas = pd.bdate_range(inicio, periods=n_dias)
    partes = []
    for k in range(n):
        r = g.normal(0.0003, g.uniform(0.012, 0.03), n_dias)
        f = g.uniform(8, 60) * np.exp(np.cumsum(r))
        a = np.r_[f[0], f[:-1]] * np.exp(g.normal(0, 0.004, n_dias))
        h = np.maximum(a, f) * (1 + g.uniform(0, 0.012, n_dias))
        l = np.minimum(a, f) * (1 - g.uniform(0, 0.012, n_dias))
        q = np.round(g.lognormal(15, 0.4, n_dias) / 100) * 100
        d = pd.DataFrame({"data": datas, "ticker": f"T{k:03d}3", "abertura": a, "maxima": h, "minima": l, "fechamento": f, "quantidade": q})
        partes.append(d)
    c = pd.concat(partes, ignore_index=True)
    for x in ["abertura", "maxima", "minima", "fechamento"]:
        c[x] = c[x].round(2)
    c["maxima"] = c[["abertura", "maxima", "minima", "fechamento"]].max(axis=1)
    c["minima"] = c[["abertura", "maxima", "minima", "fechamento"]].min(axis=1)
    c["financeiro"] = c["quantidade"] * (c["abertura"] + c["fechamento"]) / 2
    return c


def base(**kw) -> Base:
    b = acoes(**kw)
    return Base.de_cotacoes(b, cdi_diario=pd.Series(0.0004, index=pd.DatetimeIndex(sorted(b["data"].unique()))))
