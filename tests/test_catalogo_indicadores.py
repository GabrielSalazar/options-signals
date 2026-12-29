"""Testes da Tarefa 11a: catálogo completo dos 100 indicadores (referência + anti-look-ahead)."""
from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from backend.backtest_acoes import sintetico
from backend.backtest_acoes.leitura import indicadores_extras as ie
from backend.backtest_acoes.leitura.registro import INDICADORES, INDICADORES_POR_ID, listar_indicadores


def test_registro_tem_exatamente_100_indicadores_unicos():
    assert len(INDICADORES) == 100
    assert len(INDICADORES_POR_ID) == 100
    assert set(INDICADORES.keys()) == set(range(1, 101))
    lista = listar_indicadores()
    assert len(lista) == 100
    assert all(item["aquecimento"] >= 1 for item in lista)


def test_valores_referencia_indicadores_novos():
    """Valida fórmulas matemáticas conhecidas contra valores calculados à mão."""
    datas = pd.bdate_range("2025-01-02", periods=65)
    # 1. WMA(3) sobre [10, 20, 30] = (1*10 + 2*20 + 3*30) / 6 = 140/6
    s = pd.DataFrame({"A": [10.0, 20.0, 30.0, 40.0]}, index=datas[:4])
    assert ie.wma(s, 3)["A"].iloc[2] == pytest.approx(140.0 / 6.0)

    # 2. IBS: fechamento exatamente na máxima -> 1.0; na mínima -> 0.0; no meio -> 0.5
    h = pd.DataFrame({"A": [12.0, 12.0, 12.0]}, index=datas[:3])
    l = pd.DataFrame({"A": [8.0, 8.0, 8.0]}, index=datas[:3])
    c = pd.DataFrame({"A": [12.0, 8.0, 10.0]}, index=datas[:3])
    assert ie.ibs(h, l, c)["A"].tolist() == pytest.approx([1.0, 0.0, 0.5])

    # 3. Regressão linear exponencial perfeita -> R² == 1.0 e inclinação anualizada == 0.01 * 252
    cresc = pd.DataFrame({"A": 10.0 * np.exp(0.01 * np.arange(65))}, index=datas)
    slope, r2 = ie.regressao_linear_stats(cresc, 60)
    assert r2["A"].iloc[-1] == pytest.approx(1.0, abs=1e-6)
    assert slope["A"].iloc[-1] == pytest.approx(2.52, abs=1e-4)

    # 4. NR7: último candle com menor amplitude de 7 pregões -> 1.0
    h7 = pd.DataFrame({"A": [12, 13, 14, 15, 16, 17, 10.1]}, index=datas[:7], dtype=float)
    l7 = pd.DataFrame({"A": [10, 10, 10, 10, 10, 10, 10.0]}, index=datas[:7], dtype=float)
    assert ie.nr7_flag(h7, l7, 7)["A"].iloc[-1] == 1.0

    # 5. Inside bar: candle 1 contido em candle 0 -> 1.0
    hib = pd.DataFrame({"A": [20.0, 18.0, 21.0]}, index=datas[:3])
    lib = pd.DataFrame({"A": [10.0, 12.0, 11.0]}, index=datas[:3])
    ib = ie.inside_bar_flag(hib, lib)["A"]
    assert ib.iloc[1] == 1.0 and ib.iloc[2] == 0.0

    # 6. DPO causal em série constante == 0.0
    const = pd.DataFrame({"A": [50.0] * 40}, index=datas[:40])
    assert ie.dpo_causal(const, 20)["A"].iloc[-1] == pytest.approx(0.0)


def test_todos_os_100_indicadores_nao_veem_futuro():
    """Critério de aceite Tarefa 11: nenhum dos 100 indicadores muda na data de corte
    quando dados posteriores são removidos da Base."""
    base_cheia = sintetico.base(n_dias=400, n=6, semente=17)
    cortes = [base_cheia.datas[280], base_cheia.datas[360]]
    bases_cortadas = [base_cheia.cortar(d) for d in cortes]

    vazamentos: list[tuple[int, str]] = []
    for num, spec in INDICADORES.items():
        cheio = spec.calcular(base_cheia)
        for dt, b_corte in zip(cortes, bases_cortadas):
            parcial = spec.calcular(b_corte)
            if isinstance(cheio, pd.Series):
                a, b = parcial.loc[dt], cheio.loc[dt]
                if pd.isna(a) and pd.isna(b):
                    continue
                if pd.isna(a) != pd.isna(b) or abs(float(a) - float(b)) > 1e-7 * max(1.0, abs(float(b))):
                    vazamentos.append((num, spec.id))
                    break
            else:
                sa, sb = parcial.loc[dt], cheio.loc[dt]
                diff = False
                for col in sa.index:
                    a, b = sa[col], sb[col]
                    if pd.isna(a) and pd.isna(b):
                        continue
                    if pd.isna(a) != pd.isna(b) or abs(float(a) - float(b)) > 1e-7 * max(1.0, abs(float(b))):
                        diff = True
                        break
                if diff:
                    vazamentos.append((num, spec.id))
                    break

    assert vazamentos == [], f"Indicadores com vazamento de futuro: {vazamentos}"
