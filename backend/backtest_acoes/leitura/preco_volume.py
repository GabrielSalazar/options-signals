"""Leituras de preço e volume. Entram tabelas data x ticker; todas olham só para trás."""
from __future__ import annotations

import numpy as np
import pandas as pd


def media(x, n): return x.rolling(n).mean()


def atr(maxima, minima, fechamento, n=14):
    ant = fechamento.shift(1)
    tr = np.maximum(maxima - minima, np.maximum((maxima - ant).abs(), (minima - ant).abs()))
    return tr.ewm(alpha=1 / n, adjust=False, min_periods=n).mean()


def rsi(fechamento, n=14):
    d = fechamento.diff()
    ganho = d.clip(lower=0).ewm(alpha=1 / n, adjust=False, min_periods=n).mean()
    perda = (-d.clip(upper=0)).ewm(alpha=1 / n, adjust=False, min_periods=n).mean()
    return 100 * ganho / (ganho + perda)


def canal_superior(maxima, n=20):
    """Máxima dos n pregões ANTERIORES (não inclui hoje)."""
    return maxima.shift(1).rolling(n).max()


def volatilidade(fechamento, n=20):
    return np.log(fechamento).diff().rolling(n).std() * np.sqrt(252)


def volume_relativo(quantidade, n=20):
    """Volume de hoje contra a mediana dos n pregões anteriores. 1 = normal."""
    return quantidade / quantidade.shift(1).rolling(n).median()


def fluxo_chaikin(maxima, minima, fechamento, quantidade, n=20):
    """CMF, de -1 a 1: volume concentrado perto da máxima (positivo) ou da mínima do dia."""
    amplitude = (maxima - minima).where(lambda a: a > 0)
    pos = ((2 * fechamento - maxima - minima) / amplitude).fillna(0)
    return (pos * quantidade).rolling(n).sum() / quantidade.rolling(n).sum()


def vwap_movel(financeiro, quantidade_ajustada, n=20):
    """Preço médio ponderado de n pregões, com o financeiro real do COTAHIST.

    Ajustado só por desdobramento; perto de proventos grandes difere do preço ajustado.
    """
    return financeiro.rolling(n).sum() / quantidade_ajustada.rolling(n).sum()


def perfil_volume(maxima, minima, quantidade, faixas=30) -> pd.Series:
    """Volume por faixa de preço de UM ativo (Series), espalhado entre mínima e máxima do dia.

    É aproximação: o arquivo diário não diz em que preço cada negócio saiu.
    """
    d = pd.concat([maxima, minima, quantidade], axis=1, keys=["h", "l", "q"]).dropna()
    bordas = np.linspace(d["l"].min(), d["h"].max() + 1e-9, faixas + 1)
    acum = np.zeros(faixas)
    for h, l, q in d.itertuples(index=False):
        cobre = np.clip(np.minimum(bordas[1:], h) - np.maximum(bordas[:-1], l), 0, None)
        acum += q * (cobre / cobre.sum() if cobre.sum() > 0 else (bordas[:-1] <= h) & (h < bordas[1:]))
    return pd.Series(acum, index=(bordas[1:] + bordas[:-1]) / 2)


def amplitude_mercado(fechamento, n=200):
    """% das ações acima da média de n pregões: mede se o movimento é amplo ou de poucas."""
    m = fechamento.rolling(n).mean()
    validas = m.notna() & fechamento.notna()
    return ((fechamento > m) & validas).sum(axis=1) / validas.sum(axis=1).replace(0, np.nan)
