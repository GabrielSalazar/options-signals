"""Simulação diária: decide no fechamento de t, executa na abertura de t+1.

Ordem de cada pregão: eventos corporativos -> ordens da véspera -> stops -> CDI no caixa
-> marcação a mercado -> nova decisão. Só posições compradas, sem alavancagem.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Protocol

import numpy as np
import pandas as pd

from .dados.base import Base, Visao


@dataclass(frozen=True)
class Custos:
    """Frações do financeiro, por lado. Confira as tarifas na tabela vigente da B3."""
    taxas_b3: float = 0.0003
    corretagem: float = 0.0
    slippage: float = 0.0005
    participacao_max: float = 0.05  # fração do volume médio de 20 pregões por ordem

    def dobrado(self) -> "Custos":
        return Custos(2 * self.taxas_b3, 2 * self.corretagem, 2 * self.slippage, self.participacao_max)


@dataclass
class Decisao:
    """`pesos`: fração do patrimônio por ticker; quem não aparece é zerado. `stops`: preço ajustado de hoje."""
    pesos: dict[str, float]
    stops: dict[str, float] = field(default_factory=dict)


class Estrategia(Protocol):
    def decidir(self, v: Visao, posicoes: dict[str, int]) -> Decisao | None: ...  # None = não mexer


@dataclass
class Resultado:
    patrimonio: pd.Series
    trades: pd.DataFrame
    ordens: pd.DataFrame
    exposicao: pd.Series
    decisoes: dict


def _tick(p: float, compra: bool) -> float:
    return (math.ceil(p * 100 - 1e-7) if compra else math.floor(p * 100 + 1e-7)) / 100


def rodar(base: Base, estrategia: Estrategia, capital: float = 100_000.0, custos: Custos = Custos(),
          lote: int = 1, atraso: int = 1, dias_sem_negocio: int = 20, desagio_saida: float = 0.5) -> Resultado:
    """`atraso`: pregões entre decisão e execução (mínimo 1). Ação sem negócio por
    `dias_sem_negocio` pregões é encerrada no último preço com `desagio_saida`."""
    if atraso < 1:
        raise ValueError("atraso mínimo é 1: executar no preço que gerou o sinal é look-ahead")
    ab, mx, mn, fe = (base.bruto[c] for c in ["abertura", "maxima", "minima", "fechamento"])
    A, L, F = ab.values, mn.values, fe.values
    col = {t: j for j, t in enumerate(base.tickers)}
    vol20 = base.bruto["quantidade"].fillna(0).rolling(20, min_periods=1).mean().values
    eventos: dict = {}
    for ev in base.eventos.itertuples():
        i = base.datas.searchsorted(ev.data_ex)
        if i < len(base.datas):
            eventos.setdefault(i, []).append(ev)

    caixa, qtd, pm, stops, ultimo, parado, abertura = float(capital), {}, {}, {}, {}, {}, {}
    fila: dict[int, Decisao] = {}
    patrimonio, exposicao, ordens, trades, decisoes = [], [], [], [], {}

    def registrar(i, t, q, p, motivo):
        nonlocal caixa
        fin = abs(q) * p
        custo = fin * (custos.taxas_b3 + custos.corretagem)
        caixa -= q * p + custo
        ordens.append((base.datas[i], t, q, p, custo, motivo))
        if q > 0:
            antes = qtd.get(t, 0)
            pm[t] = (pm.get(t, 0.0) * antes + fin + custo) / (antes + q)
            abertura.setdefault(t, base.datas[i])
            qtd[t] = antes + q
        else:
            trades.append((t, abertura[t], base.datas[i], -q, pm[t], p, (p - pm[t]) * -q - custo, motivo))
            qtd[t] += q
            if qtd[t] == 0:
                for d in (qtd, pm, stops, abertura, parado):
                    d.pop(t, None)

    for i in range(len(base.datas)):
        for ev in eventos.get(i, []):
            t = ev.ticker
            if t not in qtd:
                continue
            if ev.tipo == "provento":
                caixa += qtd[t] * ev.valor  # simplificação: crédito na data ex
                pm[t] -= ev.valor
            else:
                exato = qtd[t] * ev.valor
                novo = int(exato + 1e-9)
                caixa += (exato - novo) * ultimo[t] / ev.valor  # fração em dinheiro
                if novo == 0:
                    trades.append((t, abertura[t], base.datas[i], qtd[t], pm[t], ultimo[t], (ultimo[t] - pm[t]) * qtd[t], "fracao"))
                    for d in (qtd, pm, stops, abertura, parado):
                        d.pop(t, None)
                    continue
                qtd[t], pm[t], ultimo[t] = novo, pm[t] / ev.valor, ultimo[t] / ev.valor
            if t in stops:
                stops[t] = stops[t] / ev.valor if ev.tipo == "desdobramento" else stops[t] - ev.valor

        dec = fila.pop(i, None)
        if dec is not None:
            def preco_ref(t):
                a = A[i, col[t]]
                return a if a == a and a > 0 else None
            pl = caixa + sum(q * (preco_ref(t) or ultimo[t]) for t, q in qtd.items())
            alvo = {}
            for t in set(dec.pesos) | set(qtd):
                p = preco_ref(t)
                if p is None:
                    continue  # não negociou: ordem expira
                quer = int(pl * dec.pesos.get(t, 0.0) / p / lote) * lote
                lim = int(custos.participacao_max * vol20[i - 1, col[t]])
                dif = quer - qtd.get(t, 0)
                alvo[t] = int(math.copysign(min(abs(dif), lim), dif))
            for t, dif in sorted(alvo.items()):
                if dif < 0:
                    registrar(i, t, dif, _tick(preco_ref(t) * (1 - custos.slippage), False), "sinal")
            compras = {t: d for t, d in alvo.items() if d > 0}
            cheio = 1 + custos.taxas_b3 + custos.corretagem
            precos = {t: _tick(preco_ref(t) * (1 + custos.slippage), True) for t in compras}
            falta = sum(d * precos[t] for t, d in compras.items()) * cheio
            escala = min(1.0, caixa / falta) if falta > 0 else 0.0
            for t, d in sorted(compras.items()):
                d = int(d * escala / lote) * lote
                if d > 0:
                    registrar(i, t, d, precos[t], "sinal")
            stops = {t: s for t, s in {**stops, **dec.stops}.items() if t in qtd}

        for t in list(stops):
            j = col[t]
            if t in qtd and L[i, j] <= stops[t]:
                bruto = min(A[i, j], stops[t]) if A[i, j] == A[i, j] else stops[t]
                registrar(i, t, -qtd[t], _tick(bruto * (1 - custos.slippage), False), "stop")

        if i > 0 and caixa > 0:
            caixa *= 1 + base.cdi_diario.iloc[i]
        for t in list(qtd):
            f = F[i, col[t]]
            if f == f:
                ultimo[t], parado[t] = f, 0
            else:
                parado[t] = parado.get(t, 0) + 1
                if parado[t] >= dias_sem_negocio:
                    registrar(i, t, -qtd[t], round(ultimo[t] * (1 - desagio_saida), 2), "saiu_da_bolsa")
        investido = sum(q * ultimo[t] for t, q in qtd.items())
        patrimonio.append(caixa + investido)
        exposicao.append(investido / patrimonio[-1])

        nova = estrategia.decidir(Visao(base, i), dict(qtd))
        if nova is not None:
            soma = sum(nova.pesos.values())
            if soma > 1 + 1e-9 or any(w < 0 or not np.isfinite(w) for w in nova.pesos.values()):
                raise ValueError(f"pesos inválidos em {base.datas[i].date()}: soma {soma:.3f}")
            decisoes[base.datas[i]] = nova
            fila[i + atraso] = nova

    return Resultado(
        pd.Series(patrimonio, index=base.datas, name="patrimonio"),
        pd.DataFrame(trades, columns=["ticker", "entrada", "saida", "quantidade", "preco_medio", "preco_saida", "resultado", "motivo"]),
        pd.DataFrame(ordens, columns=["data", "ticker", "quantidade", "preco", "custo", "motivo"]),
        pd.Series(exposicao, index=base.datas, name="exposicao"), decisoes)
