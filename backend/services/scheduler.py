"""Agendador de jobs (APScheduler).

Define os jobs de scan periódico e de limpeza. O objeto ``scheduler`` é
compartilhado com o endpoint /health para reportar estado e próximas execuções.
"""
import logging

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger

from backend.services.iv_history_service import coletar_iv_diaria
from backend.services.laboratorio_worker import executar_rotina_pos_fechamento
from backend.services.liquidity_service import coletar_liquidity_diaria
from backend.services.signal_lifecycle import refresh_signals_lifecycle
from backend.services.signal_service import cleanup_old_signals, run_scan

logger = logging.getLogger("b3_api")

scheduler = BackgroundScheduler(timezone="America/Sao_Paulo")


def start():
    """Registra os jobs e inicia o scheduler."""
    scheduler.add_job(
        run_scan,
        trigger=CronTrigger(day_of_week="mon-fri", hour="10-16", minute="0,30", timezone="America/Sao_Paulo"),
        id="scan_job",
        name="Scan Options every 30m during market hours",
        replace_existing=True,
        max_instances=1,
    )
    scheduler.add_job(
        cleanup_old_signals,
        trigger=CronTrigger(hour=2, minute=0, timezone="America/Sao_Paulo"),
        id="cleanup_job",
        name="Cleanup old signals",
        replace_existing=True,
        max_instances=1,
    )
    scheduler.add_job(
        coletar_iv_diaria,
        trigger=CronTrigger(day_of_week="mon-fri", hour=18, minute=0, timezone="America/Sao_Paulo"),
        id="iv_history_job",
        name="Coleta diaria de IV ATM (pos-fechamento)",
        replace_existing=True,
        max_instances=1,
    )
    scheduler.add_job(
        coletar_liquidity_diaria,
        trigger=CronTrigger(day_of_week="mon-fri", hour=18, minute=0, timezone="America/Sao_Paulo"),
        id="liquidity_job",
        name="Coleta diaria de OI/bid-ask/VXBR (pos-fechamento)",
        replace_existing=True,
        max_instances=1,
    )
    # Retry: o PR/BVBG do pregão pode ainda não estar publicado às 18h. Se a
    # 1ª execução coletou o arquivo de D-1 (retrocesso) ou nada, esta pega o de
    # hoje; se já coletou, o skip-if-exists torna a retry um no-op sem download.
    scheduler.add_job(
        coletar_liquidity_diaria,
        trigger=CronTrigger(day_of_week="mon-fri", hour=21, minute=30, timezone="America/Sao_Paulo"),
        id="liquidity_job_retry",
        name="Retry da coleta de OI/bid-ask/VXBR (publicacao tardia do PR)",
        replace_existing=True,
        max_instances=1,
    )
    scheduler.add_job(
        refresh_signals_lifecycle,
        trigger=CronTrigger(day_of_week="mon-fri", hour="12,15,17", minute=15, timezone="America/Sao_Paulo"),
        id="signals_lifecycle_job",
        name="Atualização de ciclo de vida dos sinais (ACTIVE/TARGET/STOP/EXPIRED)",
        replace_existing=True,
        max_instances=1,
    )
    scheduler.add_job(
        _job_laboratorio_pos_fechamento,
        trigger=CronTrigger(day_of_week="mon-fri", hour=19, minute=30, timezone="America/Sao_Paulo"),
        id="laboratorio_cotahist_job",
        name="Carga diária COTAHIST (ações B3) e snapshot do Laboratório",
        replace_existing=True,
        max_instances=1,
    )
    scheduler.start()
    logger.info("Scheduler iniciado")


def _job_laboratorio_pos_fechamento():
    try:
        res = executar_rotina_pos_fechamento()
        logger.info("Job diário do Laboratório concluído: %s", res)
    except Exception as e:
        logger.warning("Job diário do Laboratório falhou (não crítico): %s", e)


def shutdown():
    scheduler.shutdown(wait=False)
