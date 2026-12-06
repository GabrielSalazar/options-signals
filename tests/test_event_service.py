"""Testes do event_service (calendário Copom — Fase 3 Matriz v2)."""
from datetime import date, timedelta
from unittest.mock import MagicMock

import backend.services.event_service as es
from backend.services.event_service import (
    COPOM_DATAS_2026,
    COPOM_DATAS_2027,
    obter_evento_na_data,
    registrar_copom_datas,
)


def test_registrar_sem_supabase_nao_explode(monkeypatch):
    """Sem Supabase, registrar é no-op fail-safe."""
    monkeypatch.setattr(es, "get_supabase", lambda: None)
    registrar_copom_datas(ano=2026)  # não deve levantar


def test_registrar_faz_upsert_das_datas(monkeypatch):
    """Registrar faz um upsert idempotente por data Copom (2026+)."""
    mock_supabase = MagicMock()
    monkeypatch.setattr(es, "get_supabase", lambda: mock_supabase)

    registrar_copom_datas(ano=2026)

    upsert = mock_supabase.table.return_value.upsert
    assert upsert.call_count == len(COPOM_DATAS_2026) + len(COPOM_DATAS_2027)
    _, kwargs = upsert.call_args
    assert kwargs["on_conflict"] == "data,label"
    payload = upsert.call_args[0][0]
    assert payload["label"] == "COPOM"


def test_registrar_ano_desconhecido_nao_upserta(monkeypatch):
    """Ano sem datas conhecidas não gera upserts."""
    mock_supabase = MagicMock()
    monkeypatch.setattr(es, "get_supabase", lambda: mock_supabase)

    registrar_copom_datas(ano=2030)

    mock_supabase.table.return_value.upsert.assert_not_called()


def test_obter_evento_na_data_acha_label(monkeypatch):
    """Consulta retorna label quando há evento na data."""
    mock_supabase = MagicMock()
    (mock_supabase.table.return_value
     .select.return_value
     .eq.return_value
     .execute.return_value) = MagicMock(data=[{"label": "COPOM"}])
    monkeypatch.setattr(es, "get_supabase", lambda: mock_supabase)

    assert obter_evento_na_data(date(2026, 7, 15)) == "COPOM"


def test_obter_evento_na_data_sem_dado_ou_supabase(monkeypatch):
    """Sem linha ou sem Supabase, retorna None (fail-safe)."""
    mock_supabase = MagicMock()
    (mock_supabase.table.return_value
     .select.return_value
     .eq.return_value
     .execute.return_value) = MagicMock(data=[])
    monkeypatch.setattr(es, "get_supabase", lambda: mock_supabase)
    assert obter_evento_na_data(date(2026, 7, 2)) is None

    monkeypatch.setattr(es, "get_supabase", lambda: None)
    assert obter_evento_na_data(date(2026, 7, 2)) is None


def test_obter_evento_na_data_erro_supabase(monkeypatch):
    """Exceção na consulta retorna None (fail-safe)."""
    mock_supabase = MagicMock()
    (mock_supabase.table.return_value
     .select.return_value
     .eq.return_value
     .execute.side_effect) = Exception("boom")
    monkeypatch.setattr(es, "get_supabase", lambda: mock_supabase)

    assert obter_evento_na_data(date(2026, 7, 2)) is None


def test_verificar_exaustao_calendario_avisa_quando_perto_do_fim():
    """A menos de 90 dias da última data conhecida → True (warning)."""
    from backend.services.event_service import (
        COPOM_DATAS_POR_ANO,
        verificar_exaustao_calendario,
    )
    ultima = max(d for ds in COPOM_DATAS_POR_ANO.values() for d in ds)

    assert verificar_exaustao_calendario(hoje=ultima) is True
    assert verificar_exaustao_calendario(hoje=ultima - timedelta(days=200)) is False


def test_copom_2027_datas_oficiais_bcb():
    """Trava as 2 reuniões oficiais de set/out 2027 divulgadas pelo BCB."""
    assert date(2027, 9, 21) in COPOM_DATAS_2027
    assert date(2027, 9, 22) in COPOM_DATAS_2027
    assert date(2027, 10, 26) in COPOM_DATAS_2027
    assert date(2027, 10, 27) in COPOM_DATAS_2027
    assert date(2027, 9, 15) not in COPOM_DATAS_2027
    assert date(2027, 11, 3) not in COPOM_DATAS_2027
