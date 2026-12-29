"""Testes da Tarefa 11b: catálogo das 100 estratégias (estrutura, entradas/saídas à mão e anti-look-ahead)."""
from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from backend.backtest_acoes import sintetico
from backend.backtest_acoes.catalogo_estrategias import (
    CATALOGO_ESTRATEGIAS,
    CATALOGO_POR_NUMERO,
    instanciar_estrategia,
    listar_catalogo_estrategias,
    parametros_padrao_estrategia,
)
from backend.backtest_acoes.dados.base import Base
from backend.backtest_acoes.motor import Custos, rodar
from backend.backtest_acoes.validacao import estrategia_ve_futuro

ZERO = Custos(0, 0, 0, 1.0)


def test_catalogo_contem_100_estrategias_unicas_e_bem_classificadas():
    assert len(CATALOGO_ESTRATEGIAS) == 100
    assert len(CATALOGO_POR_NUMERO) == 100
    assert set(CATALOGO_POR_NUMERO.keys()) == set(range(1, 101))

    lista = listar_catalogo_estrategias()
    assert len(lista) == 100
    disponiveis = [s for s in lista if s["disponivel"]]
    indisponiveis = [s for s in lista if not s["disponivel"]]
    # 95 executáveis imediatamente (Pronta + B + C + 5 da D com dados disponíveis) e 5 da D aguardando CVM/balanços
    assert len(disponiveis) == 95
    assert len(indisponiveis) == 5
    for s in indisponiveis:
        assert s["fase"] == "D"
        assert s["motivo_indisponivel"]


def test_todas_as_95_estrategias_executaveis_nao_veem_futuro():
    """Critério de aceite Tarefa 11: TODAS as estratégias executáveis do catálogo passam
    em `estrategia_ve_futuro` (inclusive com desdobramento acontecendo DEPOIS do corte)."""
    c = sintetico.acoes(n_dias=360, n=12, semente=9)
    primeiro = sorted(c["ticker"].unique())[0]
    c.loc[c["ticker"] == primeiro, "ticker"] = "BOVA11"
    datas = sorted(c["data"].unique())
    corte = datas[300]

    # Desdobramento 2:1 em um ativo DEPOIS do corte (dia 330)
    alvo_split = sorted(c["ticker"].unique())[2]
    m = (c["ticker"] == alvo_split) & (c["data"] >= datas[330])
    for col in ("abertura", "maxima", "minima", "fechamento"):
        c.loc[m, col] /= 2.0
    ev = pd.DataFrame([(alvo_split, datas[330], "desdobramento", 2.0)], columns=["ticker", "data_ex", "tipo", "valor"])
    base = Base.de_cotacoes(c, eventos=ev)

    falhas: list[tuple[int, str, int]] = []
    for num in range(1, 101):
        spec = CATALOGO_POR_NUMERO[num]
        if not spec.disponivel:
            continue
        diffs = estrategia_ve_futuro(
            base,
            lambda sid=spec.id: instanciar_estrategia(sid, parametros_padrao_estrategia(sid)),
            corte,
        )
        if diffs:
            falhas.append((num, spec.id, len(diffs)))

    assert falhas == [], f"Estratégias com vazamento de futuro: {falhas}"


def test_entradas_e_saidas_montadas_a_mao_por_familia():
    """Testa entrada e saída determinística montadas à mão em estratégias representativas."""
    # Série controlada: 220 dias planos em R$ 10, depois sobe para R$ 15 por 20 dias e cai para R$ 8 por 20 dias
    n_plano, n_alta, n_queda = 220, 20, 20
    precos = [10.0] * n_plano + list(np.linspace(10.5, 16.0, n_alta)) + list(np.linspace(15.0, 7.0, n_queda))
    datas = pd.bdate_range("2024-01-02", periods=len(precos))
    cot = pd.DataFrame(
        {
            "data": datas,
            "ticker": "BOVA11",
            "abertura": precos,
            "maxima": [p * 1.01 for p in precos],
            "minima": [p * 0.99 for p in precos],
            "fechamento": precos,
            "quantidade": 2_000_000.0,
            "financeiro": [2_000_000.0 * p for p in precos],
        }
    )
    base = Base.de_cotacoes(cot)

    # 1. Estratégia #7 (Média de 200): entra quando rompe acima de 10 e sai quando cai abaixo da MM200
    r7 = rodar(base, instanciar_estrategia("media_200", {"periodo": 200, "max_posicoes": 1}), 10_000, ZERO)
    assert len(r7.trades) >= 1
    assert r7.trades.iloc[0]["entrada"] >= datas[n_plano]

    # 2. Estratégia #84 (BOVA11 com média de 200): entra na alta e zera na queda
    r84 = rodar(base, instanciar_estrategia("bova11_media_200", {"media": 200}), 10_000, ZERO)
    assert len(r84.trades) >= 1

    # 3. Estratégia #93 (Virada do mês): gera operações periódicas na virada dos meses
    r93 = rodar(base, instanciar_estrategia("virada_mes", {"dia_saida": 4}), 10_000, ZERO)
    assert len(r93.trades) >= 6

    # 4. Estratégia #79 (indisponível Fase D): lança ValueError explicativo
    with pytest.raises(ValueError, match="CVM"):
        instanciar_estrategia("vwap_balanco")
