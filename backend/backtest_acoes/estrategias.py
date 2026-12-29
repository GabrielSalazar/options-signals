"""Estratégias de referência. Servem para validar o motor e como régua para ideias novas."""
from __future__ import annotations

from dataclasses import dataclass

from .dados.base import Visao
from .leitura import preco_volume as pv
from .motor import Decisao


@dataclass
class ComprarEManter:
    ticker: str
    peso: float = 0.99
    _feito: bool = False

    def decidir(self, v: Visao, posicoes):
        if self._feito or self.ticker in posicoes:
            return None
        self._feito = True
        return Decisao({self.ticker: self.peso})


@dataclass
class Tendencia:
    """Rompimento do canal de Donchian acima da média longa, com stop em ATR.

    `volume_min` exige volume relativo mínimo no dia do rompimento.
    """
    canal: int = 20
    saida: int = 10
    longa: int = 200
    max_posicoes: int = 10
    stop_atr: float = 3.0
    volume_min: float | None = None

    def decidir(self, v: Visao, posicoes):
        n = self.longa + 5
        f = v.ajustado("fechamento", n)
        if len(f) < n:
            return None
        h, mi = v.ajustado("maxima", n), v.ajustado("minima", n)
        hoje = f.iloc[-1]
        sai = hoje < mi.iloc[-self.saida - 1:-1].min()
        manter = [t for t in posicoes if not sai.get(t, False)]
        uni = v.universo()
        rompe = (hoje > h.iloc[-self.canal - 1:-1].max()) & (hoje > f.iloc[-self.longa:].mean())
        cand = [t for t in uni if rompe[t] and t not in posicoes]
        if self.volume_min is not None and cand:
            vr = pv.volume_relativo(v.ajustado("quantidade", 25)[cand]).iloc[-1]
            cand = [t for t in cand if vr[t] >= self.volume_min]
        novos = cand[:max(0, self.max_posicoes - len(manter))]  # universo já vem por liquidez
        if set(manter) == set(posicoes) and not novos:
            return None
        ticks = manter + novos
        a = pv.atr(h[ticks], mi[ticks], f[ticks]).iloc[-1] if ticks else {}
        fator = v.bruto("fechamento", 1).iloc[-1] / hoje  # stop vai em preço negociado
        return Decisao({t: 1 / self.max_posicoes for t in ticks},
                       {t: float((hoje[t] - self.stop_atr * a[t]) * fator[t]) for t in novos})


@dataclass
class ReversaoMedia:
    """RSI curto sobrevendido, só acima da média longa; sai quando o RSI normaliza."""
    n_rsi: int = 2
    entrada: float = 10
    saida: float = 60
    longa: int = 200
    max_posicoes: int = 10

    def decidir(self, v: Visao, posicoes):
        n = self.longa + 5
        f = v.ajustado("fechamento", n)
        if len(f) < n:
            return None
        r = pv.rsi(f, self.n_rsi).iloc[-1]
        manter = [t for t in posicoes if not r.get(t, 0) > self.saida]
        acima = f.iloc[-1] > f.iloc[-self.longa:].mean()
        cand = sorted((t for t in v.universo() if t not in posicoes and acima[t] and r[t] < self.entrada), key=lambda t: r[t])
        novos = cand[:max(0, self.max_posicoes - len(manter))]
        if set(manter) == set(posicoes) and not novos:
            return None
        return Decisao({t: 1 / self.max_posicoes for t in manter + novos})


@dataclass
class Momentum:
    """Maiores retornos de `janela` pregões, ignorando o último mês. Rebalanceia na virada do mês."""
    janela: int = 252
    pular: int = 21
    n_acoes: int = 10
    _mes: int | None = None

    def decidir(self, v: Visao, posicoes):
        f = v.ajustado("fechamento", self.janela + 1)
        if len(f) < self.janela + 1 or v.data.month == self._mes:
            return None
        self._mes = v.data.month
        ret = (f.iloc[-1 - self.pular] / f.iloc[0] - 1)[v.universo()].dropna()
        esc = ret[ret > 0].nlargest(self.n_acoes).index
        return Decisao({t: 1 / self.n_acoes for t in esc})
