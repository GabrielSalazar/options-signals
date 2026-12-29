"""Testes que tentam derrubar um resultado antes que o mercado o faça."""
from __future__ import annotations

from itertools import product
from typing import Callable

import numpy as np
import pandas as pd

from .dados.base import Base
from .metricas import resumo
from .motor import Custos, rodar


def indicador_ve_futuro(func: Callable[[pd.DataFrame], pd.DataFrame], df: pd.DataFrame, cortes: list[int], tol=1e-9) -> list[str]:
    """Colunas cujo valor na última linha muda quando se acrescentam dados posteriores."""
    cheio, ruins = func(df.copy()), set()
    for c in cortes:
        parte = func(df.iloc[:c].copy()).iloc[-1]
        ref = cheio.loc[parte.name]
        for col in parte.index:
            a, b = parte[col], ref[col]
            if pd.isna(a) and pd.isna(b):
                continue
            if pd.isna(a) != pd.isna(b) or abs(float(a) - float(b)) > tol * max(1.0, abs(float(b))):
                ruins.add(col)
    return sorted(ruins)


def estrategia_ve_futuro(base: Base, fabrica: Callable, corte) -> list:
    """Datas até `corte` em que a decisão muda quando o futuro é apagado. Vazio = passou."""
    corte = pd.Timestamp(corte)
    a, b = rodar(base, fabrica()).decisoes, rodar(base.cortar(corte), fabrica()).decisoes
    a = {d: x for d, x in a.items() if d <= corte}

    def igual(x, y):
        return (x is not None and y is not None and x.pesos.keys() == y.pesos.keys() and x.stops.keys() == y.stops.keys()
                and all(np.isclose(x.pesos[t], y.pesos[t]) for t in x.pesos)
                and all(np.isclose(x.stops[t], y.stops[t]) for t in x.stops))
    return sorted(d for d in a.keys() | b.keys() if not igual(a.get(d), b.get(d)))


def estresse(base: Base, fabrica: Callable, custos: Custos = Custos()) -> pd.DataFrame:
    casos = {"base": {}, "custos em dobro": {"custos": custos.dobrado()}, "um pregão de atraso": {"atraso": 2}}
    return pd.DataFrame({n: resumo(rodar(base, fabrica(), **{"custos": custos, **k}), base.cdi_diario) for n, k in casos.items()}).T


def walk_forward(base: Base, classe, grade: dict, treino: int = 504, teste: int = 126, criterio="sharpe", **kw):
    """Escolhe parâmetros só com o passado e mede no trecho seguinte. Devolve retornos fora da amostra."""
    combos = [dict(zip(grade, v)) for v in product(*grade.values())]
    curvas = {i: rodar(base, classe(**c), **kw).patrimonio.pct_change().fillna(0) for i, c in enumerate(combos)}
    exc = pd.DataFrame(curvas).sub(base.cdi_diario, axis=0)
    fora, escolhas = [], []
    for ini in range(treino, len(base.datas) - 1, teste):
        tr = exc.iloc[ini - treino:ini]
        nota = (tr.mean() / tr.std().where(lambda s: s > 1e-12)) if criterio == "sharpe" else tr.mean()
        m = int(nota.idxmax()) if nota.notna().any() else 0
        fora.append(pd.DataFrame(curvas)[m].iloc[ini:ini + teste])
        escolhas.append({"inicio_teste": base.datas[ini], **combos[m], "sharpe_treino": float(nota[m] * np.sqrt(252))})
    if not fora:
        raise ValueError("histórico curto para esse treino")
    return pd.concat(fora), pd.DataFrame(escolhas)


def avaliar_leitura(leitura: pd.DataFrame, base: Base, horizonte: int = 5, faixas: int = 5, embaralhar: int = 200) -> tuple[pd.DataFrame, float]:
    """A leitura diz algo sobre os próximos pregões?

    Separa a leitura em faixas DENTRO de cada data e compara retorno e oscilação seguintes,
    da abertura de t+1 em diante. O p-valor vem de embaralhar a leitura entre ações da mesma
    data: chance de ver diferença igual ou maior entre as faixas extremas sem relação alguma.
    Pregões vizinhos se sobrepõem; por isso só usa uma data a cada `horizonte`.
    """
    ab, fe = base.ajustado["abertura"], base.ajustado["fechamento"]
    ret = fe.shift(-horizonte) / ab.shift(-1) - 1
    osc = np.log(fe).diff().abs().rolling(horizonte).mean().shift(-horizonte)
    datas = [d for d in base.datas[::horizonte] if d in leitura.index]
    x = leitura.reindex(datas).stack().rename("x")
    d = pd.concat([x, ret.stack().rename("retorno"), osc.stack().rename("oscilacao")], axis=1, join="inner").dropna()
    d.index.names = ["data", "ticker"]
    d = d[d.groupby("data")["x"].transform("size") >= faixas * 2]
    if d.empty:
        raise ValueError("poucas ações com a leitura na mesma data")
    d["faixa"] = (np.ceil(d.groupby("data")["x"].rank(pct=True, method="first") * faixas)).astype(int)
    tab = d.groupby("faixa").agg(casos=("x", "size"), leitura_media=("x", "mean"), retorno_medio=("retorno", "mean"), oscilacao=("oscilacao", "mean"))
    g = np.random.default_rng(0)
    rel = d["retorno"].values - d.groupby("data")["retorno"].transform("mean").values
    faixa, grupo = d["faixa"].values, d.index.codes[0]

    def dif(f): return rel[f == faixas].mean() - rel[f == 1].mean()
    real, ordem_f = dif(faixa), np.lexsort((faixa, grupo))
    n = 0
    for _ in range(embaralhar):
        emb = np.empty_like(faixa)
        emb[np.lexsort((g.random(len(faixa)), grupo))] = faixa[ordem_f]
        n += abs(dif(emb)) >= abs(real)
    return tab, (n + 1) / (embaralhar + 1)
