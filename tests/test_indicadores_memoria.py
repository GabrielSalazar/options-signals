"""Indicadores de janela deslizante: memória limitada e resultado igual ao cálculo direto.

Regressão do "Network Error" da Triagem: `sliding_window_view` materializava a matriz
(pregões x tickers x janela) inteira e a API caía por falta de memória.
"""
from __future__ import annotations

import tracemalloc

import numpy as np
import pandas as pd
import pytest

from backend.backtest_acoes.leitura import indicadores_extras as ie

N_PREGOES = 400
N_TICKERS = 300
TETO_MB = 90.0
LARGURA_FATIA = 23  # primo: nunca coincide com o tamanho de bloco interno


@pytest.fixture(scope="module")
def painel() -> dict[str, pd.DataFrame]:
    rng = np.random.default_rng(7)
    datas = pd.bdate_range("2024-01-02", periods=N_PREGOES)
    tickers = pd.Index([f"T{i:03d}" for i in range(N_TICKERS)], name="ticker")
    fech = 20.0 * np.exp(np.cumsum(rng.normal(0.0, 0.02, (N_PREGOES, N_TICKERS)), axis=0))
    fech[rng.random(fech.shape) < 0.01] = np.nan  # pregões sem negócio
    fech[:150, 5] = np.nan  # IPO no meio do histórico
    fech[:, 77] = np.nan  # papel sem nenhum negócio
    maxima = fech * (1.0 + rng.uniform(0.0, 0.02, fech.shape))
    minima = fech * (1.0 - rng.uniform(0.0, 0.02, fech.shape))
    qtd = np.where(np.isnan(fech), np.nan, rng.integers(1_000, 1_000_000, fech.shape).astype(float))

    def _df(x: np.ndarray) -> pd.DataFrame:
        return pd.DataFrame(x, index=datas, columns=tickers)

    return {"f": _df(fech), "h": _df(maxima), "l": _df(minima), "q": _df(qtd), "fin": _df(qtd * fech)}


CASOS = {
    "wma": lambda p: ie.wma(p["f"], 60),
    "aroon_osc": lambda p: ie.aroon_osc(p["h"], p["l"], 60),
    "regressao_linear_stats": lambda p: ie.regressao_linear_stats(p["f"], 60),
    "cci": lambda p: ie.cci(p["h"], p["l"], p["f"], 60),
    "connors_rsi": lambda p: ie.connors_rsi(p["f"]),
    "percentil_volatilidade": lambda p: ie.percentil_volatilidade(p["f"]),
    "perfil_volume_poc": lambda p: ie.perfil_volume_poc(p["h"], p["l"], p["f"], p["q"], 60),
    "vwap_ancorado_minima": lambda p: ie.vwap_ancorado_minima(p["l"], p["fin"], p["q"], 60),
    "canal_linear": lambda p: ie.canal_linear(p["f"], 60),
}


def _tabelas(res) -> tuple[pd.DataFrame, ...]:
    return res if isinstance(res, tuple) else (res,)


@pytest.mark.parametrize("nome", sorted(CASOS))
def test_pico_de_memoria_nao_cresce_com_o_universo_inteiro(nome, painel):
    tracemalloc.start()
    try:
        CASOS[nome](painel)
        pico_mb = tracemalloc.get_traced_memory()[1] / 1e6
    finally:
        tracemalloc.stop()

    assert pico_mb < TETO_MB, f"{nome} usou {pico_mb:.0f} MB"


@pytest.mark.parametrize("nome", sorted(CASOS))
def test_resultado_de_um_ticker_nao_depende_dos_demais(nome, painel):
    """Calcular o painel inteiro ou fatias de largura qualquer tem de dar o mesmo número."""
    inteiro = _tabelas(CASOS[nome](painel))
    fatias = [
        _tabelas(CASOS[nome]({k: v.iloc[:, i : i + LARGURA_FATIA] for k, v in painel.items()}))
        for i in range(0, N_TICKERS, LARGURA_FATIA)
    ]

    for pos, tabela in enumerate(inteiro):
        remontada = pd.concat([f[pos] for f in fatias], axis=1)
        pd.testing.assert_frame_equal(tabela, remontada, check_exact=False, rtol=1e-10, atol=1e-10)
        assert tabela.notna().to_numpy().any()


def test_wma_aceita_serie_unica(painel):
    serie = painel["f"]["T000"]
    pd.testing.assert_series_equal(ie.wma(serie, 10), ie.wma(painel["f"], 10)["T000"], check_names=False)
