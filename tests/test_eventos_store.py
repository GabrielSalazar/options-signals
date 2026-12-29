"""Testes de backend/services/eventos_store.py (desajuste de proventos, override manual e quarentena)."""
from __future__ import annotations

import pandas as pd
import pytest

from backend.backtest_acoes.dados.base import Base
from backend.services import eventos_store as ev_store


def test_desajustar_proventos_yfinance_reverte_split_posterior():
    """Dividendo pago de R$ 2,00 em 2022 antes de um split 2:1 em 2023 vem
    como R$ 1,00 no yfinance; ao desajustar deve voltar a R$ 2,00. Dividendo
    pago APÓS o split (R$ 0,80 em 2024) permanece R$ 0,80."""
    actions = pd.DataFrame(
        {
            "Dividends": [1.00, 0.0, 0.80],
            "Stock Splits": [0.0, 2.0, 0.0],
        },
        index=pd.to_datetime(["2022-05-10", "2023-06-15", "2024-05-10"]),
    )
    out = ev_store.desajustar_proventos_yfinance(actions, "PETR4.SA")
    assert len(out) == 3

    prov_2022 = out[(out["tipo"] == "provento") & (out["data_ex"] == pd.Timestamp("2022-05-10"))].iloc[0]
    split_2023 = out[(out["tipo"] == "desdobramento") & (out["data_ex"] == pd.Timestamp("2023-06-15"))].iloc[0]
    prov_2024 = out[(out["tipo"] == "provento") & (out["data_ex"] == pd.Timestamp("2024-05-10"))].iloc[0]

    assert prov_2022["ticker"] == "PETR4"
    assert prov_2022["valor"] == pytest.approx(2.00)
    assert split_2023["valor"] == pytest.approx(2.0)
    assert prov_2024["valor"] == pytest.approx(0.80)


def test_desajustar_proventos_yfinance_reverte_grupamento_e_multiplos_splits():
    """Grupamento 10:1 (0.1) seguido de split 2:1 (2.0) → fator combinado 0.2."""
    actions = pd.DataFrame(
        {
            "Dividends": [5.00, 0.0, 0.0],
            "Stock Splits": [0.0, 0.1, 2.0],
        },
        index=pd.to_datetime(["2021-03-01", "2022-04-01", "2024-04-01"]),
    )
    out = ev_store.desajustar_proventos_yfinance(actions, "MGLU3")
    prov = out[out["tipo"] == "provento"].iloc[0]
    assert prov["valor"] == pytest.approx(1.00)


def test_correcao_manual_nao_e_sobrescrita_por_yfinance(tmp_path):
    """Um evento com origem='manual' sobrevive a re-sincronizações do yfinance."""
    ev_store.salvar_evento_manual(
        ticker="VALE3",
        data_ex="2024-08-01",
        tipo="provento",
        valor=2.50,
        data_dir=tmp_path,
        usar_supabase=False,
    )
    novos_yf = pd.DataFrame(
        [
            {"ticker": "VALE3", "data_ex": "2024-08-01", "tipo": "provento", "valor": 1.99, "origem": "yfinance"},
            {"ticker": "VALE3", "data_ex": "2024-11-01", "tipo": "provento", "valor": 1.20, "origem": "yfinance"},
        ]
    )
    ev_store.salvar_eventos(novos_yf, data_dir=tmp_path, usar_supabase=False)

    lido = ev_store.carregar_eventos(data_dir=tmp_path, usar_supabase=False)
    agosto = lido[lido["data_ex"] == pd.Timestamp("2024-08-01")].iloc[0]
    novembro = lido[lido["data_ex"] == pd.Timestamp("2024-11-01")].iloc[0]
    assert agosto["valor"] == pytest.approx(2.50)
    assert agosto["origem"] == "manual"
    assert novembro["valor"] == pytest.approx(1.20)
    assert novembro["origem"] == "yfinance"


def test_quarentena_detecta_salto_sem_evento_e_libera_quando_evento_existe():
    datas = pd.bdate_range("2024-01-02", periods=5)
    cot = pd.DataFrame(
        [
            {"data": d, "ticker": "AAAA3", "abertura": p, "maxima": p, "minima": p, "fechamento": p, "quantidade": 1e6, "financeiro": 1e6 * p}
            for d, p in zip(datas, [20.0, 20.0, 20.0, 10.0, 10.0])
        ]
    )
    base_sem_ev = Base.de_cotacoes(cot)
    assert ev_store.tickers_em_quarentena(base_sem_ev) == {"AAAA3"}

    ev = pd.DataFrame(
        [{"ticker": "AAAA3", "data_ex": datas[3], "tipo": "desdobramento", "valor": 2.0}]
    )
    base_com_ev = Base.de_cotacoes(cot, eventos=ev)
    assert ev_store.tickers_em_quarentena(base_com_ev) == set()


def test_choque_sistemico_no_mesmo_pregao_nao_coloca_mercado_em_quarentena():
    """Quando >= 8 ações caem > 35% no mesmo pregão (choque sistêmico),
    esses movimentos reais não entram em quarentena; já um salto isolado entra."""
    datas = pd.bdate_range("2026-10-22", periods=5)
    linhas = []
    for k in range(10):
        tk = f"ACAO{k}"
        precos = [20.0, 20.0, 11.0, 11.0, 11.0]  # -45% no dia 2 (todos juntos)
        for d, p in zip(datas, precos):
            linhas.append(
                {"data": d, "ticker": tk, "abertura": p, "maxima": p, "minima": p, "fechamento": p, "quantidade": 1e6, "financeiro": 1e6 * p}
            )
    # 1 ativo com split isolado em outro dia (dia 4)
    for d, p in zip(datas, [30.0, 30.0, 30.0, 30.0, 15.0]):
        linhas.append(
            {"data": d, "ticker": "SPLIT3", "abertura": p, "maxima": p, "minima": p, "fechamento": p, "quantidade": 1e6, "financeiro": 1e6 * p}
        )
    base = Base.de_cotacoes(pd.DataFrame(linhas))
    assert ev_store.tickers_em_quarentena(base) == {"SPLIT3"}
