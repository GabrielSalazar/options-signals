"""Limpeza de jobs órfãos do Laboratório quando a API reinicia (modo inline)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from backend.api import main
from backend.services import cotacoes_store, laboratorio_worker
from backend.services import laboratorio_service as lab


def _iso(segundos_atras: float) -> str:
    return (datetime.now(timezone.utc) - timedelta(seconds=segundos_atras)).isoformat()


@pytest.fixture(autouse=True)
def _fila_em_memoria(monkeypatch):
    monkeypatch.setattr(lab, "get_supabase", lambda: None)
    monkeypatch.delenv("LABORATORIO_EXTERNAL_WORKER", raising=False)
    lab._limpar_fila_memoria()
    yield
    lab._limpar_fila_memoria()


def _job(status: str, segundos_atras: float) -> dict:
    iniciada = _iso(segundos_atras) if status == "rodando" else None
    return {"status": status, "criada_em": _iso(segundos_atras), "iniciada_em": iniciada}


def test_boot_encerra_orfas_rodando_e_na_fila(monkeypatch):
    monkeypatch.setattr(cotacoes_store, "hidratar_parquets_do_storage", lambda: 0)
    lab._MEM_JOBS.update({"a": _job("rodando", 60), "b": _job("na_fila", 60)})

    main._boot_laboratorio()

    assert [lab._MEM_JOBS[k]["status"] for k in "ab"] == ["falhou", "falhou"]
    assert "reinício" in lab._MEM_JOBS["b"]["erro"]
    assert lab._contar_fila_ativa() == 0


def test_job_enviado_durante_o_download_nao_e_interrompido(monkeypatch):
    def _download_lento() -> int:
        lab._MEM_JOBS["novo"] = _job("rodando", 0.01)
        return 5

    monkeypatch.setattr(cotacoes_store, "hidratar_parquets_do_storage", _download_lento)

    main._boot_laboratorio()

    assert lab._MEM_JOBS["novo"]["status"] == "rodando"


def test_worker_externo_mantem_a_fila_no_boot(monkeypatch):
    monkeypatch.setenv("LABORATORIO_EXTERNAL_WORKER", "1")
    monkeypatch.setattr(cotacoes_store, "hidratar_parquets_do_storage", lambda: 0)
    lab._MEM_JOBS["a"] = _job("na_fila", 60)

    main._boot_laboratorio()

    assert lab._MEM_JOBS["a"]["status"] == "na_fila"


def test_timeout_normal_nao_encerra_jobs_na_fila():
    lab._MEM_JOBS["a"] = _job("na_fila", 10_000)

    assert lab.recuperar_execucoes_travadas(timeout_segundos=600) == 0
    assert lab._MEM_JOBS["a"]["status"] == "na_fila"


def test_boot_encerra_as_duas_filas_tambem_no_supabase(monkeypatch):
    filtros: list[tuple[str, str]] = []

    class _Consulta:
        def update(self, _campos):
            return self

        def eq(self, _coluna, status):
            self.status = status
            return self

        def lt(self, coluna, _limite):
            filtros.append((self.status, coluna))
            return self

        def execute(self):
            return type("Resp", (), {"data": [{"id": self.status}]})()

    monkeypatch.setattr(lab, "get_supabase", lambda: type("SB", (), {"table": lambda *_: _Consulta()})())

    assert lab.recuperar_execucoes_travadas(timeout_segundos=0) == 2
    assert filtros == [("rodando", "iniciada_em"), ("na_fila", "criada_em")]


def test_worker_externo_carrega_o_env_antes_de_buscar_jobs(monkeypatch):
    """Sem o `.env`, o worker não conecta no Supabase e nunca enxerga a fila."""
    ordem: list[str] = []
    monkeypatch.setattr("dotenv.load_dotenv", lambda *_a, **_k: ordem.append("env"))
    monkeypatch.setattr(laboratorio_worker, "processar_um_job", lambda **_k: ordem.append("job"))
    monkeypatch.setattr("sys.argv", ["prog", "--once"])

    laboratorio_worker.main()

    assert ordem == ["env", "job"]
