"""Teste de wiring do scheduler — confirma que o job de IV está registrado."""
from backend.services import scheduler as sch


def test_start_registra_job_iv_history(monkeypatch):
    monkeypatch.setattr(sch.scheduler, "start", lambda: None)
    ids_antes = {j.id for j in sch.scheduler.get_jobs()}
    sch.start()
    ids_depois = {j.id for j in sch.scheduler.get_jobs()}
    assert "iv_history_job" in ids_depois - ids_antes or "iv_history_job" in ids_depois


def test_start_registra_job_cleanup(monkeypatch):
    """Confirma que cleanup_old_signals esta agendado (job cleanup_job)."""
    monkeypatch.setattr(sch.scheduler, "start", lambda: None)
    ids_antes = {j.id for j in sch.scheduler.get_jobs()}
    sch.start()
    ids_depois = {j.id for j in sch.scheduler.get_jobs()}
    assert "cleanup_job" in ids_depois - ids_antes or "cleanup_job" in ids_depois


def test_start_registra_job_scan(monkeypatch):
    """Confirma que run_scan esta agendado (job scan_job)."""
    monkeypatch.setattr(sch.scheduler, "start", lambda: None)
    ids_antes = {j.id for j in sch.scheduler.get_jobs()}
    sch.start()
    ids_depois = {j.id for j in sch.scheduler.get_jobs()}
    assert "scan_job" in ids_depois - ids_antes or "scan_job" in ids_depois


def test_job_lifecycle_roda_dentro_da_janela_do_keep_alive(monkeypatch):
    """Render free hiberna fora do keep-alive (seg-sex até ~17h50): job das 18:15 nunca rodava."""
    monkeypatch.setattr(sch.scheduler, "start", lambda: None)
    sch.start()
    job = sch.scheduler.get_job("signals_lifecycle_job")
    hour_field = next(f for f in job.trigger.fields if f.name == "hour")
    horas = {int(h) for h in str(hour_field).split(",")}
    assert horas and max(horas) <= 17
