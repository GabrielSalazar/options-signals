"""Testes da API e serviço do Laboratório de Ações (Tarefas 4 e 5).

Cobre:
- GET /laboratorio/status (sem dados e com dados carregados).
- GET /laboratorio/estrategias (contrato com 4 estratégias e limites de parâmetros).
- GET /laboratorio/mercado (leitura pré-calculada sem trabalho pesado no request).
- POST /laboratorio/execucoes (202 assíncrono, validação 422 em português, fila máx. 20, rate limit 5/min).
- GET /laboratorio/execucoes/{id} (ciclo na_fila -> rodando -> concluida, 404).
- Contrato de unidades (Decisão 5): todas as métricas percentuais devolvidas como fração decimal.
- Regra fixa do veredicto de robustez (Inconclusivo / Frágil / Resistiu).
"""
from __future__ import annotations

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from backend.api.limiter import limiter
from backend.api.main import app
from backend.backtest_acoes import sintetico
from backend.services import cotacoes_store, laboratorio_service, laboratorio_worker

client = TestClient(app)


@pytest.fixture(autouse=True)
def _isolamento(tmp_path, monkeypatch):
    """Isola diretório de dados, fila em memória, Supabase=None e rate limiter."""
    monkeypatch.setenv("LABORATORIO_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("LABORATORIO_INLINE_WORKER", "0")
    monkeypatch.setattr(laboratorio_service, "get_supabase", lambda: None)
    monkeypatch.setattr(cotacoes_store, "get_supabase", lambda: None)
    monkeypatch.setattr("backend.services.eventos_store.get_supabase", lambda: None)
    laboratorio_service._limpar_fila_memoria()
    limiter.reset()
    yield
    laboratorio_service._limpar_fila_memoria()
    limiter.reset()


def _popular_base_sintetica(tmp_path, n_dias: int = 320, n_ativos: int = 12):
    cot = sintetico.acoes(n_dias=n_dias, n=n_ativos, semente=7)
    # Renomeia o primeiro ticker para PETR4 (ação pura B3)
    primeiro_ticker = sorted(cot["ticker"].unique())[0]
    cot.loc[cot["ticker"] == primeiro_ticker, "ticker"] = "PETR4"
    cot["negocios"] = 500
    cot["isin"] = "BRTESTE00001"
    for ano, grupo in cot.groupby(cot["data"].dt.year):
        cotacoes_store.salvar_cotacoes_ano(grupo, int(ano), data_dir=tmp_path)
    return cot


def test_status_sem_dados_retorna_nulos():
    resp = client.get("/laboratorio/status")
    assert resp.status_code == 200
    assert resp.json() == {
        "ultimo_pregao": None,
        "primeiro_pregao": None,
        "acoes": 0,
        "eventos_suspeitos": 0,
        "limite_dias_backtest": 366,
        "max_pregoes_backtest": 252,
    }


def test_estrategias_lista_catalogo_100_estrategias_e_100_indicadores():
    resp = client.get("/laboratorio/estrategias")
    assert resp.status_code == 200
    dados = resp.json()
    assert len(dados) == 100
    ids = {e["id"] for e in dados}
    assert {"tendencia", "reversao_media", "momentum", "comprar_e_manter"} <= ids
    for est_item in dados:
        assert est_item["numero"] >= 1
        assert est_item["nome"]
        assert est_item["familia"]
        assert est_item["fase"] in ("Pronta", "B", "C", "D")
        assert est_item["descricao"]
        for p in est_item["parametros"]:
            assert {"nome", "label", "tipo", "min", "max", "padrao"} <= set(p.keys())

    # 100 indicadores registrados
    r_ind = client.get("/laboratorio/indicadores")
    assert r_ind.status_code == 200
    assert len(r_ind.json()) == 100

    # Estratégia Fase D indisponível retorna 422 com explicação em PT-BR
    r_indisp = client.post(
        "/laboratorio/execucoes",
        json={"tipo": "backtest", "estrategia": "vwap_balanco", "inicio": "2023-01-01", "fim": "2024-12-31"},
    )
    assert r_indisp.status_code == 422
    assert "CVM" in str(r_indisp.json())


def test_execucao_triagem_via_api_devolve_placar_e_metricas_em_fracao(tmp_path, monkeypatch):
    cot = _popular_base_sintetica(tmp_path, n_dias=255, n_ativos=10)
    monkeypatch.setattr(
        "backend.services.cotacoes_store.get_cdi_diario",
        lambda ini, fim: pd.Series(0.0004, index=pd.bdate_range(ini, fim)),
    )
    inicio = cot["data"].min().date().isoformat()
    fim = cot["data"].max().date().isoformat()

    r_post = client.post(
        "/laboratorio/execucoes",
        json={
            "tipo": "triagem",
            "estrategia": "catalogo_triagem",
            "parametros": {
                "estrategias_ids": ["tendencia", "reversao_media", "media_200", "virada_mes"],
                "dias_reserva": 63,
                "min_trades": 10,
                "dsr_min": 0.95,
            },
            "inicio": inicio,
            "fim": fim,
            "capital": 100000,
        },
    )
    assert r_post.status_code == 202
    exec_id = r_post.json()["id"]
    assert laboratorio_worker.processar_um_job(data_dir=tmp_path) is True

    body = client.get(f"/laboratorio/execucoes/{exec_id}").json()
    assert body["status"] == "concluida"
    res = body["resultado"]
    assert res["tipo"] == "triagem"
    assert res["resumo"]["avaliadas"] == 4
    assert len(res["placar"]) == 4
    assert 0.0 < res["referencias"]["cdi_anual_selecao"] < 1.0


def test_mercado_usa_snapshot_pre_calculado(tmp_path):
    # Sem snapshot: responde vazio sem quebrar
    r0 = client.get("/laboratorio/mercado")
    assert r0.status_code == 200
    assert r0.json()["data"] is None

    # Popula base e pré-calcula snapshot (como faz o job pós-fechamento)
    _popular_base_sintetica(tmp_path, n_dias=260, n_ativos=10)
    snap = laboratorio_service.calcular_snapshot_mercado(data_dir=tmp_path)
    assert snap["data"] is not None
    assert 0.0 <= snap["amplitude_200"] <= 1.0  # fração decimal!

    r1 = client.get("/laboratorio/mercado")
    assert r1.status_code == 200
    body = r1.json()
    assert body["data"] == snap["data"]
    assert body["total_ativos"] == 10
    assert body["altas"] + body["baixas"] + body["estaveis"] == 10
    assert len(body["destaques"]) > 0
    for item in body["destaques"]:
        if item["variacao_dia"] is not None:
            assert -1.0 <= item["variacao_dia"] <= 5.0


def test_criar_execucao_parametro_fora_da_faixa_retorna_422_em_portugues():
    resp = client.post(
        "/laboratorio/execucoes",
        json={
            "tipo": "backtest",
            "estrategia": "tendencia",
            "parametros": {"canal": 999},
            "inicio": "2024-01-01",
            "fim": "2024-12-31",
            "capital": 100000,
        },
    )
    assert resp.status_code == 422
    texto = str(resp.json())
    assert "canal" in texto
    assert "120" in texto


def test_criar_execucao_data_invertida_retorna_422():
    resp = client.post(
        "/laboratorio/execucoes",
        json={
            "tipo": "backtest",
            "estrategia": "tendencia",
            "inicio": "2024-12-31",
            "fim": "2023-01-01",
        },
    )
    assert resp.status_code == 422


def test_criar_execucao_periodo_maior_que_um_ano_retorna_422(tmp_path):
    for tipo, estrategia, params in [
        ("backtest", "tendencia", {}),
        ("backtest_lote", "lote:todas", {"modo": "todas", "familias": []}),
        ("robustez", "tendencia", {}),
        ("triagem", "catalogo_triagem", {}),
    ]:
        resp = client.post(
            "/laboratorio/execucoes",
            json={
                "tipo": tipo,
                "estrategia": estrategia,
                "parametros": params,
                "inicio": "2023-01-01",
                "fim": "2024-12-31",
            },
        )
        assert resp.status_code == 422
        assert "1 ano" in str(resp.json())

    # Validação de limite de 1 ano para trás em relação ao último pregão disponível na base
    cot = _popular_base_sintetica(tmp_path, n_dias=60, n_ativos=4)
    ult = cot["data"].max().date().isoformat()
    with pytest.raises(ValueError, match="1 ano para trás"):
        laboratorio_service.validar_periodo_backtest("2020-01-02", "2020-06-01", ultimo_pregao=ult)


def test_ciclo_assincrono_backtest_e_contrato_de_unidades_em_fracao(tmp_path, monkeypatch):
    """Contrato completo: POST devolve 202 {id}, worker processa e todas as
    métricas percentuais voltam em fração decimal (nunca multiplicadas por 100)."""
    cot = _popular_base_sintetica(tmp_path, n_dias=255, n_ativos=12)
    monkeypatch.setattr(
        "backend.services.cotacoes_store.get_cdi_diario",
        lambda ini, fim: pd.Series(0.0004, index=pd.bdate_range(ini, fim)),
    )

    inicio = cot["data"].min().date().isoformat()
    fim = cot["data"].max().date().isoformat()

    r_post = client.post(
        "/laboratorio/execucoes",
        json={
            "tipo": "backtest",
            "estrategia": "reversao_media",
            "parametros": {"n_rsi": 2, "entrada": 15, "saida": 60, "longa": 100, "max_posicoes": 5},
            "inicio": inicio,
            "fim": fim,
            "capital": 100000,
        },
    )
    assert r_post.status_code == 202
    exec_id = r_post.json()["id"]

    # Antes do worker rodar, deve estar na fila
    r_fila = client.get(f"/laboratorio/execucoes/{exec_id}")
    assert r_fila.status_code == 200
    assert r_fila.json()["status"] == "na_fila"

    # Worker processa 1 job
    assert laboratorio_worker.processar_um_job(data_dir=tmp_path) is True

    r_done = client.get(f"/laboratorio/execucoes/{exec_id}")
    assert r_done.status_code == 200
    body = r_done.json()
    assert body["status"] == "concluida"
    assert body["progresso"] == 1.0
    res = body["resultado"]
    assert res["benchmark_nome"] == "Índice Ações B3"
    assert res["aviso"] == "Resultado passado não garante resultado futuro."

    # Contrato explícito de unidades: frações decimais (ex.: 0.123, nunca 12.3)
    met = res["metricas"]
    assert -1.0 <= met["drawdown_max"] <= 0.0
    assert 0.0 <= met["exposicao_media"] <= 1.0
    assert 0.0 <= met["cdi_anual"] <= 1.0  # ~0.106 a.a., jamais 10.6
    assert abs(met["retorno_anual"]) < 5.0
    if met["acerto"] is not None:
        assert 0.0 <= met["acerto"] <= 1.0
    assert len(res["curva"]) == cot["data"].nunique()


def test_execucao_robustez_devolve_estresse_veredicto_e_walk_forward(tmp_path, monkeypatch):
    cot = _popular_base_sintetica(tmp_path, n_dias=255, n_ativos=12)
    monkeypatch.setattr(
        "backend.services.cotacoes_store.get_cdi_diario",
        lambda ini, fim: pd.Series(0.0004, index=pd.bdate_range(ini, fim)),
    )
    inicio = cot["data"].min().date().isoformat()
    fim = cot["data"].max().date().isoformat()

    r_post = client.post(
        "/laboratorio/execucoes",
        json={
            "tipo": "robustez",
            "estrategia": "reversao_media",
            "parametros": {"n_rsi": 2, "entrada": 15, "saida": 60, "longa": 100, "max_posicoes": 5},
            "inicio": inicio,
            "fim": fim,
        },
    )
    assert r_post.status_code == 202
    exec_id = r_post.json()["id"]
    assert laboratorio_worker.processar_um_job(data_dir=tmp_path) is True

    body = client.get(f"/laboratorio/execucoes/{exec_id}").json()
    assert body["status"] == "concluida"
    res = body["resultado"]
    assert res["veredicto"]["status"] in ("Resistiu", "Frágil", "Inconclusivo")
    assert [c["cenario"] for c in res["estresse"]] == [
        "base",
        "custos em dobro",
        "um pregão de atraso",
    ]
    assert res["walk_forward"] is not None
    assert len(res["walk_forward"]["janelas"]) >= 1
    assert res["aviso"] == "Resultado passado não garante resultado futuro."


def test_veredicto_robustez_regras_fixas():
    v_inc = laboratorio_service.calcular_veredicto_robustez(
        trades=29, sharpe_ic90=[0.5, 1.5], retorno_estresse_dobro=0.25, cdi_anual=0.10
    )
    assert v_inc["status"] == "Inconclusivo"

    v_fragil_ic = laboratorio_service.calcular_veredicto_robustez(
        trades=50, sharpe_ic90=[-0.1, 1.2], retorno_estresse_dobro=0.20, cdi_anual=0.10
    )
    assert v_fragil_ic["status"] == "Frágil"

    v_fragil_cdi = laboratorio_service.calcular_veredicto_robustez(
        trades=50, sharpe_ic90=[0.3, 1.2], retorno_estresse_dobro=0.08, cdi_anual=0.11
    )
    assert v_fragil_cdi["status"] == "Frágil"

    v_ok = laboratorio_service.calcular_veredicto_robustez(
        trades=50, sharpe_ic90=[0.25, 1.2], retorno_estresse_dobro=0.18, cdi_anual=0.11
    )
    assert v_ok["status"] == "Resistiu"


def test_rate_limit_cinco_por_minuto_e_fila_maxima(monkeypatch):
    # 1. Limite de fila cheia (20 pendentes) -> 429
    monkeypatch.setattr(laboratorio_service, "_contar_fila_ativa", lambda: 20)
    r_cheia = client.post(
        "/laboratorio/execucoes",
        json={"tipo": "backtest", "estrategia": "tendencia", "inicio": "2023-01-01", "fim": "2024-01-01"},
    )
    assert r_cheia.status_code == 429

    # 2. Rate limit de 5 requisições/minuto por IP -> 6ª retorna 429
    limiter.reset()
    monkeypatch.setattr(laboratorio_service, "_contar_fila_ativa", lambda: 0)
    for _ in range(5):
        r = client.post(
            "/laboratorio/execucoes",
            json={"tipo": "backtest", "estrategia": "tendencia", "inicio": "2023-01-01", "fim": "2024-01-01"},
        )
        assert r.status_code == 202
    r_sexta = client.post(
        "/laboratorio/execucoes",
        json={"tipo": "backtest", "estrategia": "tendencia", "inicio": "2023-01-01", "fim": "2024-01-01"},
    )
    assert r_sexta.status_code == 429


def test_obter_execucao_inexistente_retorna_404():
    resp = client.get("/laboratorio/execucoes/nao-existe")
    assert resp.status_code == 404


def test_aprovadas_consolida_triagem_robustez_e_backtest_em_fracoes():
    # Sem execuções concluídas -> resposta limpa e vazia
    r0 = client.get("/laboratorio/aprovadas")
    assert r0.status_code == 200
    b0 = r0.json()
    assert b0["resumo"]["total_aprovadas"] == 0
    assert b0["itens"] == []

    # Popula fila em memória com 5 execuções concluídas (3 aprovadas, 2 reprovadas) + 1 duplicada
    with laboratorio_service._MEM_LOCK:
        laboratorio_service._MEM_JOBS["bt-ok"] = {
            "id": "bt-ok",
            "tipo": "backtest",
            "estrategia": "tendencia",
            "parametros": {"canal": 20, "saida": 10},
            "inicio": "2023-01-02",
            "fim": "2025-12-30",
            "capital": 100_000.0,
            "custos": {},
            "status": "concluida",
            "progresso": 1.0,
            "criada_em": "2026-12-28T10:00:00Z",
            "concluida_em": "2026-12-28T10:01:00Z",
            "resultado": {
                "tipo": "backtest",
                "estrategia": "tendencia",
                "metricas": {
                    "retorno_anual": 0.185,
                    "retorno_total": 0.55,
                    "cdi_anual": 0.12,
                    "sharpe": 0.72,
                    "sharpe_ic90": [0.1, 1.3],
                    "drawdown_max": -0.14,
                    "calmar": 1.32,
                    "trades": 36,
                    "acerto": 0.55,
                    "fator_lucro": 1.65,
                },
                "trades": [
                    {
                        "ticker": "PETR4",
                        "entrada": "2025-01-10",
                        "saida": "2025-02-20",
                        "quantidade": 200,
                        "preco_medio": 35.0,
                        "preco_saida": 40.0,
                        "resultado": 990.0,
                        "retorno": 0.141,
                        "motivo": "sinal",
                    },
                    {
                        "ticker": "VALE3",
                        "entrada": "2025-03-01",
                        "saida": "2025-03-20",
                        "quantidade": 100,
                        "preco_medio": 60.0,
                        "preco_saida": 58.0,
                        "resultado": -205.0,
                        "retorno": -0.034,
                        "motivo": "stop",
                    },
                ],
            },
        }
        # Reprovado no backtest (retorno abaixo do CDI)
        laboratorio_service._MEM_JOBS["bt-fail"] = {
            "id": "bt-fail",
            "tipo": "backtest",
            "estrategia": "media_200",
            "parametros": {},
            "inicio": "2023-01-02",
            "fim": "2025-12-30",
            "capital": 100_000.0,
            "custos": {},
            "status": "concluida",
            "progresso": 1.0,
            "criada_em": "2026-12-28T09:00:00Z",
            "concluida_em": "2026-12-28T09:01:00Z",
            "resultado": {
                "tipo": "backtest",
                "estrategia": "media_200",
                "metricas": {
                    "retorno_anual": 0.08,
                    "cdi_anual": 0.12,
                    "sharpe": -0.25,
                    "trades": 40,
                },
                "trades": [],
            },
        }
        # Robustez Resistiu (aprovada)
        laboratorio_service._MEM_JOBS["rob-ok"] = {
            "id": "rob-ok",
            "tipo": "robustez",
            "estrategia": "momentum",
            "parametros": {"janela": 252, "pular": 21, "top_n": 10},
            "inicio": "2022-01-03",
            "fim": "2026-12-28",
            "capital": 100_000.0,
            "custos": {},
            "status": "concluida",
            "progresso": 1.0,
            "criada_em": "2026-12-28T11:00:00Z",
            "concluida_em": "2026-12-28T11:05:00Z",
            "resultado": {
                "tipo": "robustez",
                "estrategia": "momentum",
                "veredicto": {"status": "Resistiu", "motivos": ["Passou em todos os critérios."]},
                "metricas_base": {
                    "retorno_anual": 0.22,
                    "cdi_anual": 0.12,
                    "sharpe": 0.95,
                    "sharpe_ic90": [0.22, 1.65],
                    "drawdown_max": -0.18,
                    "trades": 58,
                    "acerto": 0.57,
                },
                "estresse": [
                    {"cenario": "custos em dobro", "retorno_anual": 0.195, "cdi_anual": 0.12}
                ],
            },
        }
        # Robustez Frágil (reprovada)
        laboratorio_service._MEM_JOBS["rob-fail"] = {
            "id": "rob-fail",
            "tipo": "robustez",
            "estrategia": "reversao_media",
            "parametros": {},
            "inicio": "2022-01-03",
            "fim": "2026-12-28",
            "capital": 100_000.0,
            "custos": {},
            "status": "concluida",
            "progresso": 1.0,
            "criada_em": "2026-12-28T11:10:00Z",
            "concluida_em": "2026-12-28T11:12:00Z",
            "resultado": {
                "tipo": "robustez",
                "estrategia": "reversao_media",
                "veredicto": {"status": "Frágil", "motivos": ["IC inclui zero"]},
                "metricas_base": {"retorno_anual": 0.14, "cdi_anual": 0.12, "sharpe": 0.2, "trades": 40},
            },
        }
        # Triagem com 1 aprovada e 1 reprovada
        laboratorio_service._MEM_JOBS["tri-ok"] = {
            "id": "tri-ok",
            "tipo": "triagem",
            "estrategia": "catalogo_triagem",
            "parametros": {},
            "inicio": "2022-01-03",
            "fim": "2026-12-28",
            "capital": 100_000.0,
            "custos": {},
            "status": "concluida",
            "progresso": 1.0,
            "criada_em": "2026-12-28T12:00:00Z",
            "concluida_em": "2026-12-28T12:10:00Z",
            "resultado": {
                "tipo": "triagem",
                "referencias": {"cdi_anual_selecao": 0.12},
                "placar": [
                    {
                        "numero": 66,
                        "id": "momentum_sem_indice",
                        "nome": "Momentum sem o índice",
                        "status": "aprovada",
                        "retorno_anual": 0.26,
                        "retorno_custos_dobro": 0.23,
                        "sharpe": 1.45,
                        "sharpe_ic90": [0.55, 2.1],
                        "dsr": 0.97,
                        "drawdown_max": -0.15,
                        "trades": 72,
                        "acerto": 0.61,
                        "reserva": {"retorno_anual": 0.21, "sharpe": 0.88},
                    },
                    {
                        "numero": 7,
                        "id": "media_200",
                        "nome": "Média de 200",
                        "status": "reprovada_selecao",
                        "retorno_anual": 0.05,
                        "sharpe": -0.4,
                        "trades": 45,
                    },
                ],
            },
        }

    resp = client.get("/laboratorio/aprovadas")
    assert resp.status_code == 200
    body = resp.json()
    assert body["resumo"]["total_execucoes_concluidas"] == 5
    assert body["resumo"]["total_aprovadas"] == 3
    assert body["resumo"]["por_triagem"] == 1
    assert body["resumo"]["por_robustez"] == 1
    assert body["resumo"]["por_backtest"] == 1
    assert body["resumo"]["estrategias_unicas"] == 3

    # Ordenação por rigor: triagem -> robustez -> backtest
    origens = [i["origem"] for i in body["itens"]]
    assert origens == ["triagem", "robustez", "backtest"]

    # Contrato de frações decimais + trades detalhados no backtest
    bt_item = body["itens"][2]
    assert bt_item["estrategia_id"] == "tendencia"
    assert bt_item["metricas"]["retorno_anual"] == pytest.approx(0.185)
    assert bt_item["metricas"]["excesso_cdi"] == pytest.approx(0.065)
    assert bt_item["total_operacoes_positivas"] == 1
    assert bt_item["total_operacoes_negativas"] == 1
    assert bt_item["top_ativos"][0]["ticker"] == "PETR4"
    assert len(bt_item["ultimas_operacoes"]) == 2

    # Filtro por origem e min_trades
    r_bt = client.get("/laboratorio/aprovadas?origem=backtest&min_trades=40")
    assert r_bt.status_code == 200
    assert r_bt.json()["itens"] == []

    r_rob = client.get("/laboratorio/aprovadas?origem=robustez")
    assert r_rob.status_code == 200
    assert len(r_rob.json()["itens"]) == 1
    assert r_rob.json()["itens"][0]["estrategia_id"] == "momentum"


def test_validacoes_parametros_triagem_estrategias_e_criacao():
    # Validações de triagem
    for params_bad in [
        {"fases": []},
        {"fases": ["Z"]},
        {"dias_reserva": 10},
        {"min_trades": 2},
        {"dsr_min": 0.2},
        {"correlacao_max": 0.1},
        {"estrategias_ids": []},
        {"estrategias_ids": ["nao_existe"]},
    ]:
        with pytest.raises(ValueError):
            laboratorio_service.validar_parametros_triagem(params_bad)

    # Validações de estratégia (tipo int, float, str, limites e regras cruzadas)
    for est, params_bad in [
        ("inexistente", {}),
        ("tendencia", {"desconhecido": 1}),
        ("tendencia", {"canal": True}),
        ("tendencia", {"canal": 10.5}),
        ("tendencia", {"canal": 1}),
        ("tendencia", {"canal": 999}),
        ("tendencia_eficiente", {"ker_min": "abc"}),
        ("tendencia_eficiente", {"ker_min": float("nan")}),
        ("tendencia_eficiente", {"ker_min": 0.01}),
        ("tendencia_eficiente", {"ker_min": 0.99}),
        ("comprar_e_manter", {"ticker": "INVALIDO!!!"}),
        ("reversao_media", {"entrada": 70, "saida": 60}),
        ("momentum", {"janela": 60, "pular": 60}),
        ("amplitude_mercado_regime", {"entrada": 0.4, "saida": 0.5}),
        ("troca_regime", {"adx_tendencia": 20, "adx_reversao": 25}),
    ]:
        with pytest.raises(ValueError):
            laboratorio_service.validar_parametros_estrategia(est, params_bad)

    # Validações de criar_execucao (tipo, datas, capital)
    with pytest.raises(ValueError):
        laboratorio_service.criar_execucao(
            tipo="invalido", estrategia="tendencia", parametros={}, inicio="2023-01-01", fim="2024-01-01"
        )
    with pytest.raises(ValueError):
        laboratorio_service.criar_execucao(
            tipo="backtest", estrategia="tendencia", parametros={}, inicio="2024-01-01", fim="2023-01-01"
        )
    with pytest.raises(ValueError):
        laboratorio_service.criar_execucao(
            tipo="backtest", estrategia="tendencia", parametros={}, inicio="2023-01-01", fim="2024-01-01", capital=100
        )

    # Router 422 em origem inválida e criar_execucao com ValueError
    assert client.get("/laboratorio/aprovadas?origem=invalida").status_code == 422


def test_caminhos_supabase_fallback_worker_travado_e_erros_execucao(tmp_path, monkeypatch):
    from unittest.mock import MagicMock

    # 1. obter_status com cache válido e cache corrompido
    cot = _popular_base_sintetica(tmp_path, n_dias=30, n_ativos=4)
    st_base = cotacoes_store.status_base(data_dir=tmp_path)
    cache_arq = laboratorio_service._arquivo_status_cache(tmp_path)
    cache_arq.write_text('{"ultimo_pregao": "' + st_base["ultimo_pregao"] + '", "eventos_suspeitos": 3}', encoding="utf-8")
    assert laboratorio_service.obter_status(data_dir=tmp_path)["eventos_suspeitos"] == 3
    cache_arq.write_text("{json_invalido", encoding="utf-8")
    assert laboratorio_service.obter_status(data_dir=tmp_path)["eventos_suspeitos"] == 0

    # 2. obter_leitura_mercado com arquivo local corrompido -> fallback para Supabase -> fallback vazio
    snap_arq = laboratorio_service._arquivo_snapshot_mercado(tmp_path)
    snap_arq.write_text("{corrompido", encoding="utf-8")
    sb_mkt = MagicMock()
    sb_mkt.table.return_value.select.return_value.order.return_value.limit.return_value.execute.return_value = MagicMock(
        data=[{"payload": {"data": "2026-12-28", "amplitude_200": 0.5, "altas": 1, "baixas": 0, "estaveis": 0, "total_ativos": 1, "destaques": []}}]
    )
    monkeypatch.setattr(laboratorio_service, "get_supabase", lambda: sb_mkt)
    assert laboratorio_service.obter_leitura_mercado(data_dir=tmp_path)["data"] == "2026-12-28"

    sb_mkt.table.side_effect = RuntimeError("sb down")
    assert laboratorio_service.obter_leitura_mercado(data_dir=tmp_path)["data"] is None
    assert laboratorio_service.calcular_snapshot_mercado(data_dir=tmp_path / "sem_dados")["data"] is None

    # 3. Fluxos Supabase com erro caindo em memória (_contar_fila_ativa, criar_execucao, obter, atualizar, reclamar, recuperar, aprovadas)
    monkeypatch.setattr(laboratorio_service, "get_supabase", lambda: sb_mkt)
    assert laboratorio_service._contar_fila_ativa() == 0
    criado = laboratorio_service.criar_execucao(
        tipo="backtest",
        estrategia="tendencia",
        parametros={},
        inicio=cot["data"].min().date().isoformat(),
        fim=cot["data"].max().date().isoformat(),
        despachar_inline=False,
    )
    exec_id = criado["id"]
    assert laboratorio_service.obter_execucao(exec_id)["status"] == "na_fila"
    assert laboratorio_service.reclamar_proxima_execucao()["id"] == exec_id
    assert laboratorio_service.reclamar_proxima_execucao() is None

    # Recuperar execuções travadas em memória (iniciada_em antiga)
    with laboratorio_service._MEM_LOCK:
        laboratorio_service._MEM_JOBS[exec_id]["iniciada_em"] = "2020-01-01T00:00:00+00:00"
    assert laboratorio_service.recuperar_execucoes_travadas(timeout_segundos=60) == 1
    assert laboratorio_service.obter_execucao(exec_id)["status"] == "falhou"

    # processar_execucao_por_id inexistente -> None; processar_execucao com erro -> status='falhou'
    assert laboratorio_service.processar_execucao_por_id("inexistente") is None
    res_fail = laboratorio_service.processar_execucao(
        {
            "id": exec_id,
            "tipo": "backtest",
            "estrategia": "tendencia",
            "parametros": {},
            "inicio": "2020-01-01",
            "fim": "2020-06-01",
            "capital": 100_000.0,
            "custos": {},
            "status": "na_fila",
        },
        data_dir=tmp_path / "dir_vazio",
    )
    assert res_fail["status"] == "falhou"

    # 4. Fluxos Supabase bem-sucedidos (mock completo de tabela)
    sb_ok = MagicMock()
    t = sb_ok.table.return_value
    t.select.return_value.in_.return_value.execute.return_value = MagicMock(count=2, data=[])
    t.select.return_value.eq.return_value.limit.return_value.execute.return_value = MagicMock(
        data=[{"id": "sb-1", "tipo": "backtest", "estrategia": "tendencia", "status": "concluida", "progresso": 1.0}]
    )
    t.select.return_value.eq.return_value.order.return_value.limit.return_value.execute.return_value = MagicMock(
        data=[{"id": "sb-1", "tipo": "backtest", "estrategia": "tendencia", "status": "na_fila"}]
    )
    t.update.return_value.eq.return_value.eq.return_value.execute.return_value = MagicMock(
        data=[{"id": "sb-1", "status": "rodando"}]
    )
    t.update.return_value.eq.return_value.lt.return_value.execute.return_value = MagicMock(data=[{"id": "sb-1"}])
    monkeypatch.setattr(laboratorio_service, "get_supabase", lambda: sb_ok)
    assert laboratorio_service._contar_fila_ativa() == 2
    assert laboratorio_service.obter_execucao("sb-1")["id"] == "sb-1"
    assert laboratorio_service.reclamar_proxima_execucao()["id"] == "sb-1"
    assert laboratorio_service.recuperar_execucoes_travadas() == 1
    assert laboratorio_service.listar_aprovadas()["resumo"]["total_execucoes_concluidas"] == 1

    # 5. Backtest base curta (< 5 pregões), ticker ausente em comprar_e_manter e robustez < 252 pregões
    monkeypatch.setattr(laboratorio_service, "get_supabase", lambda: None)
    base_curta = sintetico.base(n_dias=4, n=3, semente=1)
    with pytest.raises(ValueError, match="curto"):
        laboratorio_service.executar_backtest_em_base(base_curta, "tendencia", {})

    base_30 = sintetico.base(n_dias=60, n=4, semente=2)
    with pytest.raises(ValueError, match="não encontrado"):
        laboratorio_service.executar_backtest_em_base(base_30, "comprar_e_manter", {"ticker": "ZZZZ9"})

    res_rob_curta = laboratorio_service.executar_robustez_em_base(base_30, "tendencia", {})
    assert res_rob_curta["walk_forward"] is None
    assert "252" in (res_rob_curta["walk_forward_aviso"] or "")

    # 6. Avaliar aprovação backtest com amostra < 30 trades e deduplicação em listar_aprovadas
    ok_peq, mot_peq = laboratorio_service.avaliar_aprovacao_backtest(
        {"trades": 12, "retorno_anual": 0.20, "cdi_anual": 0.12, "sharpe": 0.8}, min_trades=1
    )
    assert ok_peq is True and any("Amostra reduzida" in m for m in mot_peq)
    assert laboratorio_service.avaliar_aprovacao_backtest(None)[0] is False
    assert laboratorio_service.avaliar_aprovacao_backtest({"trades": 0})[0] is False
    assert laboratorio_service._meta_estrategia("custom_id", "Custom")["nome"] == "Custom"
    assert laboratorio_service._f("invalido") is None
    with pytest.raises(ValueError):
        laboratorio_service.listar_aprovadas(origem="errada")


def test_execucao_backtest_lote_inteiro_e_por_categorias_integra_aprovadas(tmp_path, monkeypatch):
    # Validações de parâmetros do backtest_lote
    for bad in [
        {"modo": "invalido"},
        {"modo": "categorias", "familias": []},
        {"modo": "categorias", "familias": ["Categoria Inexistente"]},
        {"modo": "todas", "estrategias_ids": []},
        {"modo": "todas", "estrategias_ids": ["nao_existe"]},
    ]:
        with pytest.raises(ValueError):
            laboratorio_service.validar_parametros_backtest_lote(bad)

    r_bad = client.post(
        "/laboratorio/execucoes",
        json={"tipo": "backtest_lote", "estrategia": "lote:categorias", "parametros": {"modo": "categorias", "familias": []}, "inicio": "2024-01-01", "fim": "2024-12-31"},
    )
    assert r_bad.status_code == 422

    # Gera base em alta para garantir pelo menos 1 estratégia aprovada no lote -> entra em /aprovadas
    cot = _popular_base_sintetica(tmp_path, n_dias=260, n_ativos=10)
    monkeypatch.setattr(
        "backend.services.cotacoes_store.get_cdi_diario",
        lambda ini, fim: pd.Series(0.0, index=pd.bdate_range(ini, fim)),
    )
    inicio = cot["data"].min().date().isoformat()
    fim = cot["data"].max().date().isoformat()

    # 1. Execução por categoria ("Referência" tem 4 estratégias rápidas)
    r_cat = client.post(
        "/laboratorio/execucoes",
        json={
            "tipo": "backtest_lote",
            "estrategia": "lote:categorias",
            "parametros": {"modo": "categorias", "familias": ["Referência"]},
            "inicio": inicio,
            "fim": fim,
            "capital": 100000,
        },
    )
    assert r_cat.status_code == 202
    eid = r_cat.json()["id"]
    assert laboratorio_worker.processar_um_job(data_dir=tmp_path) is True

    body = client.get(f"/laboratorio/execucoes/{eid}").json()
    assert body["status"] == "concluida"
    res = body["resultado"]
    assert res["tipo"] == "backtest_lote"
    assert res["modo"] == "categorias"
    assert res["resumo"]["executadas"] == 4
    assert res["resumo"]["total_acoes_universo"] == 10
    assert len(res["resumo_por_categoria"]) == 1
    assert res["resumo_por_categoria"][0]["familia"] == "Referência"
    for item in res["resultados"]:
        assert "expectativa" in item
        assert "expectativa_brl" in item
        assert "payoff" in item
        if item["trades"] > 0:
            assert item["expectativa"] is not None
            assert item["expectativa_brl"] is not None

    # Aprovadas do lote aparecem automaticamente em GET /laboratorio/aprovadas
    aprov = client.get("/laboratorio/aprovadas").json()
    assert aprov["resumo"]["total_aprovadas"] == res["resumo"]["aprovadas"]
    assert "melhor_expectativa" in aprov["resumo"]
    if res["resumo"]["aprovadas"] > 0:
        assert aprov["itens"][0]["nivel_rigor"] == "Backtest em Lote (> CDI)"
        assert "expectativa" in aprov["itens"][0]["metricas"]

    # 2. Modo "todas" com subset explícito via estrategias_ids
    r_sub = client.post(
        "/laboratorio/execucoes",
        json={
            "tipo": "backtest_lote",
            "estrategia": "lote:todas",
            "parametros": {"modo": "todas", "estrategias_ids": ["tendencia", "comprar_e_manter"]},
            "inicio": inicio,
            "fim": fim,
            "capital": 100000,
        },
    )
    assert r_sub.status_code == 202
    assert laboratorio_worker.processar_um_job(data_dir=tmp_path) is True
    b2 = client.get(f"/laboratorio/execucoes/{r_sub.json()['id']}").json()
    assert b2["status"] == "concluida"
    assert b2["resultado"]["resumo"]["executadas"] == 2
