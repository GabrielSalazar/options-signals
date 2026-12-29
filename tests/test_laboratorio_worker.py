"""Testes do worker assíncrono do Laboratório de Ações (`laboratorio_worker.py`)."""
from __future__ import annotations

import sys
import time
from datetime import date

from backend.services import cotacoes_store, laboratorio_service, laboratorio_worker


def test_processar_um_job_fila_vazia_sucesso_e_timeout(monkeypatch):
    monkeypatch.setattr(laboratorio_service, "recuperar_execucoes_travadas", lambda timeout_segundos=600: 0)

    # 1. Fila vazia -> retorna False
    monkeypatch.setattr(laboratorio_service, "reclamar_proxima_execucao", lambda: None)
    assert laboratorio_worker.processar_um_job() is False

    # 2. Sucesso -> chama processar_execucao e retorna True
    chamado = []
    monkeypatch.setattr(
        laboratorio_service,
        "reclamar_proxima_execucao",
        lambda: {"id": "job-ok", "tipo": "backtest", "estrategia": "tendencia"},
    )
    monkeypatch.setattr(
        laboratorio_service,
        "processar_execucao",
        lambda job, data_dir=None: chamado.append((job["id"], data_dir)),
    )
    assert laboratorio_worker.processar_um_job(data_dir="/tmp/lab") is True
    assert chamado == [("job-ok", "/tmp/lab")]

    # 3. Timeout -> marca job como falhou
    atualizados = []
    monkeypatch.setattr(
        laboratorio_service,
        "reclamar_proxima_execucao",
        lambda: {"id": "job-slow", "tipo": "triagem", "estrategia": "catalogo_triagem"},
    )

    def _lento(job, data_dir=None):
        time.sleep(0.5)

    monkeypatch.setattr(laboratorio_service, "processar_execucao", _lento)
    monkeypatch.setattr(
        laboratorio_service,
        "_atualizar_execucao",
        lambda exec_id, campos: atualizados.append((exec_id, campos)),
    )
    assert laboratorio_worker.processar_um_job(timeout_segundos=0.05) is True
    assert len(atualizados) == 1
    assert atualizados[0][0] == "job-slow"
    assert atualizados[0][1]["status"] == "falhou"
    assert "exceder" in atualizados[0][1]["erro"]


def test_executar_rotina_pos_fechamento_e_handle_signal(monkeypatch):
    monkeypatch.setattr(
        cotacoes_store,
        "baixar_e_salvar_dia",
        lambda dia, data_dir=None: {"status": "ok", "data": dia.isoformat(), "linhas": 420},
    )
    monkeypatch.setattr(
        laboratorio_service,
        "calcular_snapshot_mercado",
        lambda data_dir=None: {"data": "2026-12-28", "total_ativos": 410},
    )

    res = laboratorio_worker.executar_rotina_pos_fechamento(dia=date(2026, 12, 28))
    assert res == {
        "cotahist": {"status": "ok", "data": "2026-12-28", "linhas": 420},
        "mercado_data": "2026-12-28",
        "ativos": 410,
    }

    laboratorio_worker._RODANDO = True
    laboratorio_worker._handle_signal(2, None)
    assert laboratorio_worker._RODANDO is False
    laboratorio_worker._RODANDO = True


def test_main_cli_modos_pos_fechamento_once_e_loop(monkeypatch):
    chamadas = []

    monkeypatch.setattr(
        laboratorio_worker,
        "executar_rotina_pos_fechamento",
        lambda dia=None, data_dir=None: chamadas.append(("pos", dia, data_dir)) or {"ok": True},
    )
    monkeypatch.setattr(
        laboratorio_worker,
        "processar_um_job",
        lambda data_dir=None: chamadas.append(("once", data_dir)) or False,
    )

    # Modo --pos-fechamento --dia
    monkeypatch.setattr(sys, "argv", ["prog", "--pos-fechamento", "--dia", "2026-12-28", "--data-dir", "/tmp/x"])
    laboratorio_worker.main()
    assert chamadas[-1] == ("pos", date(2026, 12, 28), "/tmp/x")

    # Modo --once
    monkeypatch.setattr(sys, "argv", ["prog", "--once"])
    laboratorio_worker.main()
    assert chamadas[-1] == ("once", None)

    # Modo loop contínuo: 1ª iteração lança exceção, 2ª fica ociosa e encerra via sleep
    estado = {"n": 0}

    def _job_loop(data_dir=None):
        estado["n"] += 1
        if estado["n"] == 1:
            raise RuntimeError("erro transitório")
        return False

    def _sleep_para(_s):
        if estado["n"] >= 2:
            laboratorio_worker._RODANDO = False

    laboratorio_worker._RODANDO = True
    monkeypatch.setattr(laboratorio_worker, "processar_um_job", _job_loop)
    monkeypatch.setattr(laboratorio_worker.time, "sleep", _sleep_para)
    monkeypatch.setattr(sys, "argv", ["prog"])
    laboratorio_worker.main()
    assert estado["n"] == 2
    laboratorio_worker._RODANDO = True
