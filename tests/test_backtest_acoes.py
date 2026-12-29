import io
import zipfile

import numpy as np
import pandas as pd
import pytest

from backend.backtest_acoes import estrategias as est
from backend.backtest_acoes import sintetico
from backend.backtest_acoes.dados import cotahist
from backend.backtest_acoes.dados.base import Base
from backend.backtest_acoes.leitura import preco_volume as pv
from backend.backtest_acoes.motor import Custos, Decisao, rodar
from backend.backtest_acoes.validacao import (
    avaliar_leitura,
    estrategia_ve_futuro,
    estresse,
    indicador_ve_futuro,
    walk_forward,
)

ZERO = Custos(0, 0, 0, 1.0)


def linha(data, ticker, mercado, bdi, a, h, l, f, compra, venda, neg, q, fin, isin, strike=0, venc="99991231", fator=1):
    b = [" "] * 245
    def por(pos, s): b[pos - 1:pos - 1 + len(s)] = list(s)
    def p(v): return f"{round(v * 100):013d}"
    por(1, "01"); por(3, data); por(11, bdi); por(13, ticker.ljust(12)); por(25, f"{mercado:03d}"); por(28, "EMPRESA".ljust(12))
    for pos, v in [(57, a), (70, h), (83, l), (96, (h + l) / 2), (109, f), (122, compra), (135, venda), (189, strike)]:
        por(pos, p(v))
    por(148, f"{neg:05d}"); por(153, f"{q:018d}"); por(171, f"{round(fin * 100):018d}"); por(203, venc); por(211, f"{fator:07d}"); por(231, isin)
    return "".join(b)


@pytest.fixture
def zip_cotahist():
    ls = ["00COTAHIST.2026BOVESPA 20261223".ljust(245),
          linha("20261223", "PETR4", 10, "02", 36.1, 36.9, 35.8, 36.5, 36.49, 36.51, 40000, 30_000_000, 1.09e9, "BRPETRACNPR6"),
          linha("20261223", "PETRA360", 70, "78", 1.4, 1.6, 1.3, 1.5, 1.48, 1.52, 900, 500_000, 7.4e5, "BRPETRACNPR6", 36.0, "20270115"),
          linha("20261223", "PETRM350", 80, "82", 0.7, 0.8, 0.6, 0.7, 0.69, 0.72, 300, 200_000, 1.4e5, "BRPETRACNPR6", 35.0, "20270115"),
          linha("20261223", "GRUP3", 10, "02", 500, 510, 490, 505, 504, 506, 10, 1000, 5050, "BRGRUPACNOR1", fator=1000),
          "99COTAHIST.2026".ljust(245)]
    f = io.BytesIO()
    with zipfile.ZipFile(f, "w") as z:
        z.writestr("COTAHIST_D23122026.TXT", "\r\n".join(ls).encode("latin-1"))
    return f.getvalue()


def quadro(precos, ab=None, mn=None, q=1e6):
    d = pd.bdate_range("2024-01-01", periods=len(precos))
    precos = np.array(precos, float); ab = np.array(ab if ab is not None else precos, float)
    mn = np.array(mn if mn is not None else np.minimum(ab, precos), float)
    return pd.DataFrame({"data": d, "ticker": "AAAA3", "abertura": ab, "maxima": np.maximum(ab, precos), "minima": mn,
                         "fechamento": precos, "quantidade": q, "financeiro": q * precos}).dropna(subset=["fechamento"])


class Fixa:
    def __init__(self, plano): self.plano, self.i = plano, -1
    def decidir(self, v, pos):
        self.i += 1
        return self.plano.get(self.i)


# ---------- dados ----------
def test_cotahist_le_precos_strike_e_ofertas(zip_cotahist):
    df = cotahist.ler_zip(zip_cotahist)
    ac = cotahist.acoes(df).set_index("ticker")
    assert ac.loc["PETR4", "fechamento"] == 36.5 and ac.loc["PETR4", "financeiro"] == 1.09e9
    assert ac.loc["GRUP3", "fechamento"] == pytest.approx(0.505)  # fator de cotação 1000
    assert set(ac.index) == {"PETR4", "GRUP3"}  # opções ficam de fora


# Linha verbatim do COTAHIST_D02072026, já registrada em docs/superpowers/plans/2026-07-03-cotahist-parser-proprio.md
LINHA_REAL = "012026070202PETR4       010PETROBRAS   PN      N2   R$  000000000378900000000038460000000003765000000000379300000000037960000000003793000000000379627351000000000021888800000000083028224600000000000000009999123100000010000000000000BRPETRACNPR6228"


def test_cotahist_com_linha_real():
    x = cotahist.acoes(cotahist.ler_linhas([LINHA_REAL])).iloc[0]
    assert (x["ticker"], x["data"], x["isin"]) == ("PETR4", pd.Timestamp("2026-07-02"), "BRPETRACNPR6")
    assert (x["abertura"], x["maxima"], x["minima"], x["fechamento"]) == (37.89, 38.46, 37.65, 37.96)
    assert (x["melhor_compra"], x["melhor_venda"], x["negocios"]) == (37.93, 37.96, 27351)
    assert x["financeiro"] / x["quantidade"] == pytest.approx(x["medio"], abs=0.01)  # confere os campos entre si


def test_cotahist_falha_alto_com_layout_errado():
    with pytest.raises(cotahist.LayoutInvalido):
        cotahist.ler_linhas(["00070".ljust(120)])


def test_desdobramento_nao_vira_queda_e_evento_faltando_e_apontado():
    c = quadro([20, 20, 20, 10, 10])
    ev = pd.DataFrame([("AAAA3", c["data"][3], "desdobramento", 2.0)], columns=["ticker", "data_ex", "tipo", "valor"])
    b = Base.de_cotacoes(c, eventos=ev)
    assert b.ajustado["fechamento"]["AAAA3"].tolist() == [10] * 5
    assert b.ajustado["quantidade"]["AAAA3"].iloc[0] == 2e6
    assert b.suspeitas().empty and len(Base.de_cotacoes(c).suspeitas()) == 1


# ---------- motor ----------
def test_executa_na_abertura_seguinte():
    c = quadro([10, 10, 12, 12], ab=[10, 10, 11, 12])
    r = rodar(Base.de_cotacoes(c), Fixa({1: Decisao({"AAAA3": 0.5})}), 1000, ZERO)
    o = r.ordens.iloc[0]
    assert o["data"] == c["data"][2] and o["preco"] == 11 and o["quantidade"] == 45


def test_atraso_zero_e_proibido():
    with pytest.raises(ValueError):
        rodar(Base.de_cotacoes(quadro([10, 11])), Fixa({}), atraso=0)


def test_stop_com_gap_sai_na_abertura_e_nao_no_stop():
    b = Base.de_cotacoes(quadro([10, 10, 10, 7], ab=[10, 10, 10, 8], mn=[10, 10, 10, 7]))
    r = rodar(b, Fixa({0: Decisao({"AAAA3": 0.5}, {"AAAA3": 9.0})}), 1000, ZERO)
    assert r.trades.iloc[0][["preco_saida", "motivo"]].tolist() == [8.0, "stop"]


def test_provento_e_desdobramento_preservam_patrimonio():
    c = quadro([20, 20, 19, 9.5, 9.5])
    ev = pd.DataFrame([("AAAA3", c["data"][2], "provento", 1.0), ("AAAA3", c["data"][3], "desdobramento", 2.0)],
                      columns=["ticker", "data_ex", "tipo", "valor"])
    r = rodar(Base.de_cotacoes(c, eventos=ev), Fixa({0: Decisao({"AAAA3": 0.9})}), 1000, ZERO)
    assert np.allclose(r.patrimonio, 1000)


def test_acao_que_some_da_bolsa_gera_perda():
    d = pd.concat([quadro([10] * 40).assign(ticker="VIVA3"), quadro([10] * 10 + [np.nan] * 30)])
    r = rodar(Base.de_cotacoes(d), Fixa({0: Decisao({"AAAA3": 0.5})}), 1000, ZERO)
    assert r.trades.iloc[0]["motivo"] == "saiu_da_bolsa" and r.patrimonio.iloc[-1] == pytest.approx(750)


def test_ordem_respeita_volume_e_caixa_nunca_fica_negativo():
    b = Base.de_cotacoes(quadro([10] * 30, q=1000))
    r = rodar(b, Fixa({5: Decisao({"AAAA3": 1.0})}), 100_000, Custos(participacao_max=0.05))
    assert r.ordens["quantidade"].iloc[0] == 50
    r = rodar(Base.de_cotacoes(quadro([10] * 30)), Fixa({5: Decisao({"AAAA3": 1.0})}), 1000, Custos(0.01, 0, 0.01, 1))
    o = r.ordens.iloc[0]
    assert o["quantidade"] * o["preco"] + o["custo"] <= 1000


def test_contabilidade_fecha():
    b = sintetico.base(n_dias=500, n=15)
    r = rodar(b, est.ReversaoMedia(), custos=Custos())
    aberto = r.ordens.groupby("ticker")["quantidade"].sum()
    assert (aberto >= 0).all() and len(r.trades) > 20
    assert r.exposicao.max() <= 1 + 1e-9


def test_confere_com_biblioteca_bt():
    bt = pytest.importorskip("bt")
    b = sintetico.base(n_dias=400, n=5)
    t = b.tickers[0]
    b.cdi_diario[:] = 0
    r = rodar(b, est.ComprarEManter(t, 1.0), 1e7, ZERO)
    ab = b.bruto["abertura"][[t]].iloc[1:2]
    precos = pd.concat([ab, b.bruto["fechamento"][[t]].iloc[1:].set_axis(b.datas[1:] + pd.Timedelta(hours=17))])
    s = bt.Strategy("bh", [bt.algos.RunOnce(), bt.algos.SelectAll(), bt.algos.WeighEqually(), bt.algos.Rebalance()])
    ref = bt.run(bt.Backtest(s, precos, initial_capital=1e7, progress_bar=False)).prices["bh"]
    assert r.patrimonio.iloc[-1] / 1e7 == pytest.approx(ref.iloc[-1] / ref.iloc[1], rel=1e-4)


# ---------- leituras ----------
def test_indicadores_nao_veem_futuro_e_o_detector_funciona():
    c = sintetico.acoes(n_dias=300, n=1).set_index("data")
    def leituras(d):
        h, l, f, q = d["maxima"], d["minima"], d["fechamento"], d["quantidade"]
        return pd.DataFrame({"rsi": pv.rsi(f), "atr": pv.atr(h, l, f), "canal": pv.canal_superior(h), "vr": pv.volume_relativo(q),
                             "cmf": pv.fluxo_chaikin(h, l, f, q), "vwap": pv.vwap_movel(d["financeiro"], q)})
    assert indicador_ve_futuro(leituras, c, [100, 180, 250]) == []

    def trapaca(d):
        return leituras(d).assign(x=d["fechamento"].rolling(5, center=True).mean())
    assert indicador_ve_futuro(trapaca, c, [100, 180]) == ["x"]


def test_perfil_de_volume_conserva_o_total():
    c = sintetico.acoes(n_dias=120, n=1)
    assert pv.perfil_volume(c["maxima"], c["minima"], c["quantidade"]).sum() == pytest.approx(c["quantidade"].sum())


# ---------- validação ----------
@pytest.mark.parametrize("fabrica", [est.Tendencia, est.ReversaoMedia, est.Momentum])
def test_estrategias_nao_veem_futuro(fabrica):
    c = sintetico.acoes(n_dias=420, n=20)
    d = sorted(c["data"].unique())
    m = (c["ticker"] == "T0013") & (c["data"] >= d[380])  # desdobramento DEPOIS do corte
    for x in ["abertura", "maxima", "minima", "fechamento"]: c.loc[m, x] /= 2
    ev = pd.DataFrame([("T0013", d[380], "desdobramento", 2.0)], columns=["ticker", "data_ex", "tipo", "valor"])
    b = Base.de_cotacoes(c, eventos=ev)
    assert estrategia_ve_futuro(b, fabrica, d[350]) == []


def test_estrategia_trapaceira_e_detectada():
    class Trapaca:
        def decidir(self, v, pos):
            f = v._b.ajustado["fechamento"]
            return Decisao({f.iloc[min(v._i + 5, len(f) - 1)].div(f.iloc[v._i]).idxmax(): 1.0})
    b = sintetico.base(n_dias=80, n=6)
    assert estrategia_ve_futuro(b, Trapaca, b.datas[50])


def test_avaliar_leitura_separa_sinal_de_ruido():
    b = sintetico.base(n_dias=500, n=30)
    g = np.random.default_rng(3)
    ruido = pd.DataFrame(g.normal(size=(500, 30)), index=b.datas, columns=b.tickers)
    futuro = b.ajustado["fechamento"].shift(-5) / b.ajustado["abertura"].shift(-1)
    assert avaliar_leitura(ruido, b)[1] > 0.05
    tab, p = avaliar_leitura(futuro, b)
    assert p < 0.01 and tab["retorno_medio"].is_monotonic_increasing


def test_walk_forward_e_estresse_rodam():
    b = sintetico.base(n_dias=700, n=15)
    fora, esc = walk_forward(b, est.ReversaoMedia, {"entrada": [5, 15]}, treino=350, teste=100)
    assert fora.index.is_unique and fora.index[0] == b.datas[350] and len(esc) == 4
    e = estresse(b, est.ReversaoMedia)
    assert e.loc["custos em dobro", "retorno_anual"] < e.loc["base", "retorno_anual"]


def test_resumo_calcula_expectativa_matematica_e_payoff():
    from backend.backtest_acoes.metricas import resumo
    from backend.backtest_acoes.motor import Resultado

    datas = pd.bdate_range("2025-01-02", periods=10)
    pat = pd.Series(np.linspace(100_000.0, 102_000.0, len(datas)), index=datas)
    cdi = pd.Series(0.0, index=datas)
    ordens = pd.DataFrame(
        [(datas[0], "PETR4", 100, 10.0, 0.0, "sinal")],
        columns=["data", "ticker", "quantidade", "preco", "custo", "motivo"],
    )
    # 1) Mesma alocação (R$ 1.000/trade): idêntico à fórmula clássica (acerto*ganho - erro*|perda|)
    trades_iguais = pd.DataFrame(
        [
            ("PETR4", datas[0], datas[1], 100, 10.0, 11.0, 100.0, "sinal"),
            ("VALE3", datas[1], datas[2], 50, 20.0, 24.0, 200.0, "sinal"),
            ("ITUB4", datas[2], datas[3], 50, 20.0, 19.0, -50.0, "stop"),
            ("BBAS3", datas[3], datas[4], 100, 10.0, 9.5, -50.0, "stop"),
        ],
        columns=["ticker", "entrada", "saida", "quantidade", "preco_medio", "preco_saida", "resultado", "motivo"],
    )
    res_eq = Resultado(pat, trades_iguais, ordens, pd.Series(0.5, index=datas), {})
    m = resumo(res_eq, cdi, sementes=0)
    assert m["acerto"] == pytest.approx(0.5)
    assert m["ganho_medio"] == pytest.approx(0.15)
    assert m["perda_media"] == pytest.approx(-0.05)
    assert m["payoff"] == pytest.approx(3.0)
    assert m["expectativa"] == pytest.approx(0.5 * 0.15 - 0.5 * 0.05)
    assert m["expectativa_brl"] == pytest.approx((100 + 200 - 50 - 50) / 4)

    # 2) Rebalanceamentos parciais minúsculos (2 ações em perda) não invertem o sinal com FL > 1
    trades_rebal = pd.DataFrame(
        [
            ("PETR4", datas[0], datas[1], 1000, 10.0, 10.5, 500.0, "sinal"),
            ("CYRE3", datas[1], datas[2], 2, 20.0, 16.0, -8.0, "sinal"),
            ("CYRE3", datas[2], datas[3], 2, 20.0, 16.0, -8.0, "sinal"),
            ("CYRE3", datas[3], datas[4], 2, 20.0, 16.0, -8.0, "sinal"),
        ],
        columns=["ticker", "entrada", "saida", "quantidade", "preco_medio", "preco_saida", "resultado", "motivo"],
    )
    m_reb = resumo(Resultado(pat, trades_rebal, ordens, pd.Series(0.5, index=datas), {}), cdi, sementes=0)
    assert m_reb["fator_lucro"] > 10.0
    assert m_reb["expectativa"] > 0.0 and m_reb["expectativa_brl"] > 0.0
    assert m_reb["fator_lucro"] == pytest.approx((m_reb["acerto"] / (1 - m_reb["acerto"])) * m_reb["payoff"])

    # Sem trades: todos NaN
    res_vazio = Resultado(pat, trades_iguais.iloc[0:0], ordens, pd.Series(0.0, index=datas), {})
    m0 = resumo(res_vazio, cdi, sementes=0)
    assert np.isnan(m0["expectativa"]) and np.isnan(m0["expectativa_brl"]) and np.isnan(m0["payoff"])
