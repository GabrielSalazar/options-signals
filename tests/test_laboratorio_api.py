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
    # Renomeia o primeiro ticker para BOVA11 para testar benchmark na curva
    primeiro_ticker = sorted(cot["ticker"].unique())[0]
    cot.loc[cot["ticker"] == primeiro_ticker, "ticker"] = "BOVA11"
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
    }


def test_estrategias_lista_quatro_estrategias_com_limites():
    resp = client.get("/laboratorio/estrategias")
    assert resp.status_code == 200
    dados = resp.json()
    ids = [e["id"] for e in dados]
    assert ids == ["tendencia", "reversao_media", "momentum", "comprar_e_manter"]
    for est_item in dados:
        assert est_item["nome"]
        assert est_item["descricao"]
        assert len(est_item["parametros"]) >= 2
        for p in est_item["parametros"]:
            assert {"nome", "label", "tipo", "min", "max", "padrao"} <= set(p.keys())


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
            "inicio": "2023-01-01",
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


def test_ciclo_assincrono_backtest_e_contrato_de_unidades_em_fracao(tmp_path, monkeypatch):
    """Contrato completo: POST devolve 202 {id}, worker processa e todas as
    métricas percentuais voltam em fração decimal (nunca multiplicadas por 100)."""
    cot = _popular_base_sintetica(tmp_path, n_dias=360, n_ativos=12)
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
    assert res["benchmark_nome"] == "BOVA11"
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
    cot = _popular_base_sintetica(tmp_path, n_dias=360, n_ativos=12)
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
