"""Testes da Tarefa 12 (Triagem anti-overfitting) e critério estatístico da Tarefa 8."""
from __future__ import annotations

import numpy as np
import pandas as pd

from backend.backtest_acoes import sintetico
from backend.backtest_acoes.catalogo_estrategias import instanciar_estrategia
from backend.backtest_acoes.dados.base import Base
from backend.backtest_acoes.metricas import resumo
from backend.backtest_acoes.motor import Custos, rodar
from backend.backtest_acoes.triagem import (
    agrupar_correlacionadas,
    deflated_sharpe_ratio,
    executar_triagem,
)
from backend.services.laboratorio_service import calcular_veredicto_robustez


def test_deflated_sharpe_penaliza_multiplas_tentativas():
    """Mesmo retorno excessivo tem DSR muito menor quando resulta de 100 tentativas vs. 1."""
    rng = np.random.default_rng(7)
    exc = rng.normal(loc=0.0004, scale=0.01, size=504)
    dsr_1, sr0_1 = deflated_sharpe_ratio(exc, n_tentativas=1)
    dsr_100, sr0_100 = deflated_sharpe_ratio(exc, n_tentativas=100)
    assert sr0_1 == 0.0
    assert sr0_100 > 0.3
    assert dsr_100 < dsr_1


def test_agrupar_correlacionadas_mantem_uma_por_cluster():
    idx = pd.bdate_range("2024-01-02", periods=60)
    rng = np.random.default_rng(3)
    s1 = pd.Series(rng.normal(0, 0.01, 60), index=idx)
    s2 = s1 * 0.95 + pd.Series(rng.normal(0, 0.001, 60), index=idx)  # corr > 0.95 com s1
    s3 = pd.Series(rng.normal(0, 0.01, 60), index=idx)  # independente

    reps, clusters, lideres = agrupar_correlacionadas(
        ["melhor", "clone", "independente"],
        {"melhor": s1, "clone": s2, "independente": s3},
        correlacao_max=0.70,
    )
    assert reps == ["melhor", "independente"]
    assert clusters["melhor"] == clusters["clone"]
    assert clusters["independente"] != clusters["melhor"]
    assert lideres["clone"] == "melhor"


def test_triagem_em_dados_aleatorios_barra_falsos_positivos():
    """Critério de aceite Tarefa 12: em dados puramente aleatórios (ruído sem sinal real),
    o protocolo de triagem com DSR + custos em dobro + holdout aprova no máximo 1 estratégia."""
    # Gera mercado puramente aleatório sem drift real (retorno médio ~0, CDI positivo)
    rng = np.random.default_rng(123)
    datas = pd.bdate_range("2021-01-04", periods=520)
    linhas = []
    for k in range(12):
        tk = "BOVA11" if k == 0 else f"RND{k:02d}3"
        rets = rng.normal(0.0, 0.018, len(datas))
        fech = 20.0 * np.exp(np.cumsum(rets))
        ab = fech * np.exp(rng.normal(0.0, 0.003, len(datas)))
        hi = np.maximum(ab, fech) * (1.0 + rng.uniform(0.002, 0.015, len(datas)))
        lo = np.minimum(ab, fech) * (1.0 - rng.uniform(0.002, 0.015, len(datas)))
        q = 1_000_000.0
        for d, o, h, l, c in zip(datas, ab, hi, lo, fech):
            linhas.append(
                {
                    "data": d,
                    "ticker": tk,
                    "abertura": o,
                    "maxima": h,
                    "minima": l,
                    "fechamento": c,
                    "quantidade": q,
                    "financeiro": q * c,
                }
            )
    cdi = pd.Series(0.0004, index=datas)
    base_ruido = Base.de_cotacoes(pd.DataFrame(linhas), cdi_diario=cdi)

    amostra_estrategias = [
        "tendencia",
        "donchian_55_20",
        "media_200",
        "cruzamento_50_200",
        "macd_acima_zero",
        "supertrend",
        "reversao_media",
        "rsi_14_sobrevendido",
        "bollinger_inferior",
        "ibs_baixo",
        "momentum",
        "momentum_6m",
        "obv_antes_preco",
        "cmf_persistente",
        "bova11_media_200",
        "virada_mes",
    ]
    out = executar_triagem(
        base_ruido,
        estrategias_ids=amostra_estrategias,
        dias_reserva=150,
        min_trades=20,
        dsr_min=0.95,
    )
    assert out["resumo"]["avaliadas"] == len(amostra_estrategias)
    assert out["resumo"]["aprovadas_reserva"] <= 1
    assert len(out["placar"]) == len(amostra_estrategias)
    # Verifica unidade em fração decimal nas métricas do placar
    assert 0.0 < out["referencias"]["cdi_anual_selecao"] < 0.5


def test_tarefa8_estrategia_aleatoria_raramente_recebe_resistiu():
    """Critério de aceite Tarefa 8: estratégia aleatória em dados sintéticos não recebe
    'Resistiu' com frequência (medido em múltiplas sementes)."""
    base = sintetico.base(n_dias=360, n=12, semente=77)
    base.cdi_diario[:] = 0.0004
    custos = Custos()
    resistiu = 0
    total_sementes = 20
    for sem in range(1, total_sementes + 1):
        res = rodar(base, instanciar_estrategia("entradas_aleatorias", {"semente": sem, "duracao_media": 10}), 100_000, custos)
        m = resumo(res, base.cdi_diario, sementes=100)
        res_2x = rodar(base, instanciar_estrategia("entradas_aleatorias", {"semente": sem, "duracao_media": 10}), 100_000, custos.dobrado())
        m_2x = resumo(res_2x, base.cdi_diario, sementes=0)
        v = calcular_veredicto_robustez(
            trades=int(m["trades"]),
            sharpe_ic90=m["sharpe_ic90"],
            retorno_estresse_dobro=float(m_2x["retorno_anual"]),
            cdi_anual=float(m["cdi_anual"]),
        )
        if v["status"] == "Resistiu":
            resistiu += 1
    taxa = resistiu / total_sementes
    assert taxa <= 0.15, f"Taxa de 'Resistiu' para estratégia aleatória alta demais: {taxa:.1%}"


def test_triagem_casos_borda_dsr_vizinhos_e_historico_curto():
    import pytest

    from backend.backtest_acoes.catalogo_estrategias import CATALOGO_ESTRATEGIAS
    from backend.backtest_acoes.triagem import _f, _metricas_na_janela, _parametros_vizinhos

    assert _f(None) is None
    assert _f("nao-numero") is None
    assert _f(float("nan")) is None
    assert _f(1.5) == 1.5

    # Série curta e série constante -> DSR 0
    assert deflated_sharpe_ratio(np.array([0.01, 0.02]), n_tentativas=10) == (0.0, 0.0)
    assert deflated_sharpe_ratio(np.zeros(50), n_tentativas=10) == (0.0, 0.0)

    # _parametros_vizinhos para int, float e estratégia sem parâmetros calibráveis
    v_int = _parametros_vizinhos(CATALOGO_ESTRATEGIAS["tendencia"], {"canal": 20, "saida": 10})
    assert len(v_int) == 2
    v_int_bump = _parametros_vizinhos(CATALOGO_ESTRATEGIAS["reversao_media"], {"n_rsi": 2, "entrada": 10, "saida": 60, "longa": 200, "max_posicoes": 5})
    assert len(v_int_bump) >= 1
    v_float = _parametros_vizinhos(CATALOGO_ESTRATEGIAS["tendencia_eficiente"], {"ker_min": 0.4, "ker_saida": 0.2})
    assert len(v_float) == 2
    assert _parametros_vizinhos(CATALOGO_ESTRATEGIAS["vwap_balanco"], {}) == []

    # Histórico curto (< 180 pregões) levanta ValueError claro
    base_curta = sintetico.base(n_dias=100, n=5, semente=1)
    with pytest.raises(ValueError, match="180"):
        executar_triagem(base_curta, estrategias_ids=["tendencia"])

    # _metricas_na_janela com janela muito curta (< 5 dias) faz fallback sem falhar
    res_curto = rodar(base_curta, instanciar_estrategia("virada_mes", {}), 100_000, Custos())
    m_fallback = _metricas_na_janela(res_curto, base_curta.cdi_diario, base_curta.datas[-2])
    assert "retorno_anual" in m_fallback


def test_triagem_fluxo_completo_sobreviventes_vizinhos_correlacao_e_reserva(monkeypatch):
    """Cobre todas as etapas do funil da Triagem: custos em dobro, estabilidade de vizinhos,
    DSR, agrupamento por correlação (> 70%), aprovação e reprovação na reserva, erro e indisponível."""
    from backend.backtest_acoes import triagem as tri_mod

    rng = np.random.default_rng(42)
    datas = pd.bdate_range("2021-01-04", periods=360)
    linhas = []
    # Tendência forte na seleção (primeiros 260 pregões) e manutenção suave na reserva
    for k in range(6):
        tk = "BOVA11" if k == 0 else f"BUL{k:02d}3"
        rets = np.concatenate([
            rng.normal(0.0028, 0.006, 260),
            rng.normal(0.0018, 0.006, 100),
        ])
        fech = 20.0 * np.exp(np.cumsum(rets))
        ab = fech * 0.999
        hi = fech * 1.005
        lo = fech * 0.995
        q = 1_000_000.0
        for d, o, h, l, c in zip(datas, ab, hi, lo, fech):
            linhas.append(
                {
                    "data": d,
                    "ticker": tk,
                    "abertura": o,
                    "maxima": h,
                    "minima": l,
                    "fechamento": c,
                    "quantidade": q,
                    "financeiro": q * c,
                }
            )
    base_alta = Base.de_cotacoes(pd.DataFrame(linhas), cdi_diario=pd.Series(0.0, index=datas))

    # Inclui 2 estratégias correlacionadas em alta, 1 que lança erro simulado e 1 indisponível (Fase D)
    orig_inst = tri_mod.instanciar_estrategia

    def _inst_com_erro(est_id: str, params: dict):
        if est_id == "aroon":
            raise RuntimeError("falha simulada")
        return orig_inst(est_id, params)

    monkeypatch.setattr(tri_mod, "instanciar_estrategia", _inst_com_erro)

    progs: list[float] = []
    out = executar_triagem(
        base_alta,
        estrategias_ids=[
            "comprar_e_manter",
            "pesos_iguais",
            "menor_volatilidade",
            "media_200",
            "aroon",
            "vwap_balanco",
        ],
        dias_reserva=90,
        min_trades=1,
        dsr_min=0.50,
        correlacao_max=0.70,
        testar_vizinhos=True,
        on_progresso=progs.append,
    )
    assert len(progs) >= 3
    por_id = {r["id"]: r for r in out["placar"]}
    assert por_id["vwap_balanco"]["status"] == "indisponivel"
    assert any("Erro na execução" in m for m in por_id["aroon"]["motivos"])
    assert out["resumo"]["passaram_selecao"] >= 1
    assert out["resumo"]["finalistas_pos_correlacao"] >= 1
    assert out["resumo"]["aprovadas_reserva"] >= 1

    # Também cobre reprovada_reserva: reserva em queda forte derruba finalista na reserva
    linhas_crash = []
    for k in range(6):
        tk = "BOVA11" if k == 0 else f"CRS{k:02d}3"
        rets = np.concatenate([
            rng.normal(0.0030, 0.005, 260),
            rng.normal(-0.0040, 0.008, 100),
        ])
        fech = 20.0 * np.exp(np.cumsum(rets))
        for d, c in zip(datas, fech):
            linhas_crash.append(
                {
                    "data": d,
                    "ticker": tk,
                    "abertura": c * 0.999,
                    "maxima": c * 1.004,
                    "minima": c * 0.996,
                    "fechamento": c,
                    "quantidade": 1_000_000.0,
                    "financeiro": 1_000_000.0 * c,
                }
            )
    base_crash = Base.de_cotacoes(pd.DataFrame(linhas_crash), cdi_diario=pd.Series(0.0002, index=datas))
    out_crash = executar_triagem(
        base_crash,
        estrategias_ids=["pesos_iguais", "menor_volatilidade", "tendencia"],
        dias_reserva=90,
        min_trades=1,
        dsr_min=0.50,
        correlacao_max=0.70,
        testar_vizinhos=True,
    )
    statuses = {r["status"] for r in out_crash["placar"]}
    assert "reprovada_reserva" in statuses or "eliminada_correlacao" in statuses
