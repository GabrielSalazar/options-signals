"""Testes da Tarefa 10: adaptador causal de indicadores do projeto (`adaptador.py`).

Cobre:
- `indicador_ve_futuro` em TODAS as colunas entregues pelo adaptador (0 vazamentos).
- Marcações de topo/fundo locais só aparecem na data de confirmação (t + pivot_ordem).
- Exposição via `Visao.leitura()` nunca entrega nada após `Visao.data`.
- Cache por versão de dados/código funciona e retorna estatísticas de tempo/memória.
"""
from __future__ import annotations

import pandas as pd

from backend.backtest_acoes import sintetico
from backend.backtest_acoes.dados.base import Base, Visao
from backend.backtest_acoes.leitura import adaptador
from backend.backtest_acoes.validacao import indicador_ve_futuro


def test_adaptador_nenhuma_coluna_ve_futuro():
    """Critério de aceite Tarefa 10: nenhuma coluna entregue muda ao adicionar dados futuros."""
    cot = sintetico.acoes(n_dias=340, n=1, semente=11).set_index("data")
    ruins = indicador_ve_futuro(adaptador.calcular_por_ativo, cot, [120, 220, 300])
    assert ruins == [], f"Colunas com vazamento de futuro no adaptador: {ruins}"


def test_adaptador_pivots_so_disponiveis_apos_confirmacao():
    """Um topo no índice i com pivot_ordem=1 só pode aparecer no índice i+1."""
    datas = pd.bdate_range("2025-01-02", periods=45)
    # Preço plano em 10, com um pico isolado no índice 35 (valor 20)
    fech = [10.0] * 45
    fech[35] = 20.0
    df = pd.DataFrame(
        {
            "abertura": fech,
            "maxima": [p + 0.5 for p in fech],
            "minima": [p - 0.5 for p in fech],
            "fechamento": fech,
            "quantidade": [1_000_000.0] * 45,
        },
        index=datas,
    )
    out = adaptador.calcular_por_ativo(df)
    # No dia do pico (35), ainda NÃO pode estar confirmado (precisa do candle 36)
    assert out["is_topo_confirmado"].iloc[35] == 0.0
    # No dia seguinte (36), o topo de 20.5 passa a ficar confirmado!
    assert out["is_topo_confirmado"].iloc[36] == 1.0
    assert out["ultimo_topo_confirmado"].iloc[36] == 20.5


def test_adaptador_enriquecer_base_cache_e_visao():
    adaptador.limpar_cache()
    base = sintetico.base(n_dias=120, n=4, semente=5)
    cols = ("ema21", "rsi", "cmf", "ultimo_topo_confirmado")

    _, stats1 = adaptador.enriquecer_base(base, colunas=cols)
    assert stats1["cache_hit"] == 0.0
    assert stats1["memoria_mb"] >= 0.0

    # Visao.leitura nunca entrega nada depois da data atual
    visao = Visao(base, 60)
    rsi_v = visao.leitura("rsi")
    assert rsi_v.index[-1] == base.datas[60]
    assert len(rsi_v) == 61

    # Segunda chamada com mesma base acerta cache
    base2 = Base(base.bruto, base.eventos, base.cdi_diario)
    _, stats2 = adaptador.enriquecer_base(base2, colunas=cols)
    assert stats2["cache_hit"] == 1.0
    adaptador.limpar_cache()
