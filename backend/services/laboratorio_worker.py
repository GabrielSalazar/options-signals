"""Worker separado do Laboratório de Ações.

Roda fora do processo web FastAPI (`python -m backend.services.laboratorio_worker`):
- Reclama 1 execução `na_fila` por vez (sem sobrecarregar CPU/RAM).
- Aplica timeout rígido de 10 minutos por execução e recupera jobs travados.
- Disponibiliza rotina pós-fechamento (`--pos-fechamento`) para baixar COTAHIST
  diário e recalcular o snapshot de mercado pré-calculado.
"""
from __future__ import annotations

import argparse
import logging
import signal
import time
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FuturesTimeoutError
from datetime import date, datetime, timezone
from pathlib import Path

from backend.services import cotacoes_store, laboratorio_service

logger = logging.getLogger("b3_worker")

_POLL_INTERVALO_SEGUNDOS = 2.0
_RODANDO = True


def processar_um_job(
    data_dir: Path | str | None = None,
    timeout_segundos: int = laboratorio_service.TIMEOUT_EXECUCAO_SEGUNDOS,
) -> bool:
    """Reclama e executa no máximo 1 job da fila. Retorna True se processou algo."""
    laboratorio_service.recuperar_execucoes_travadas(timeout_segundos=timeout_segundos)
    job = laboratorio_service.reclamar_proxima_execucao()
    if job is None:
        return False

    exec_id = str(job["id"])
    logger.info("Worker iniciou execução %s (%s / %s)", exec_id, job["tipo"], job["estrategia"])
    pool = ThreadPoolExecutor(max_workers=1)
    fut = pool.submit(laboratorio_service.processar_execucao, job, data_dir)
    try:
        fut.result(timeout=timeout_segundos)
        logger.info("Worker finalizou execução %s", exec_id)
    except FuturesTimeoutError:
        logger.error("Execução %s excedeu timeout de %ds", exec_id, timeout_segundos)
        laboratorio_service._atualizar_execucao(
            exec_id,
            {
                "status": "falhou",
                "erro": f"Execução cancelada após exceder {timeout_segundos // 60} minutos.",
                "concluida_em": datetime.now(timezone.utc).isoformat(),
            },
        )
    finally:
        pool.shutdown(wait=False, cancel_futures=True)
    return True


def executar_rotina_pos_fechamento(
    dia: date | None = None,
    data_dir: Path | str | None = None,
) -> dict:
    """Baixa o COTAHIST do pregão e atualiza o snapshot pré-calculado de mercado."""
    alvo = dia or date.today()
    res_cot = cotacoes_store.baixar_e_salvar_dia(alvo, data_dir=data_dir)
    snapshot = laboratorio_service.calcular_snapshot_mercado(data_dir=data_dir)
    return {"cotahist": res_cot, "mercado_data": snapshot.get("data"), "ativos": snapshot.get("total_ativos", 0)}


def _handle_signal(_signum, _frame) -> None:
    global _RODANDO
    _RODANDO = False
    logger.info("Sinal de encerramento recebido pelo worker do laboratório.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Worker assíncrono do Laboratório de Ações.")
    parser.add_argument("--once", action="store_true", help="Processa no máximo 1 job e encerra.")
    parser.add_argument("--pos-fechamento", action="store_true", help="Executa carga diária + snapshot de mercado.")
    parser.add_argument("--dia", type=str, default=None, help="Data YYYY-MM-DD para --pos-fechamento.")
    parser.add_argument("--data-dir", type=str, default=None, help="Diretório dos Parquets COTAHIST.")
    args = parser.parse_args()

    from dotenv import load_dotenv

    load_dotenv(".env")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    signal.signal(signal.SIGINT, _handle_signal)
    signal.signal(signal.SIGTERM, _handle_signal)

    if args.pos_fechamento:
        alvo = date.fromisoformat(args.dia) if args.dia else date.today()
        res = executar_rotina_pos_fechamento(dia=alvo, data_dir=args.data_dir)
        logger.info("Rotina pós-fechamento concluída: %s", res)
        return

    if args.once:
        processar_um_job(data_dir=args.data_dir)
        return

    logger.info("Worker do Laboratório de Ações iniciado (poll=%.1fs).", _POLL_INTERVALO_SEGUNDOS)
    while _RODANDO:
        try:
            teve = processar_um_job(data_dir=args.data_dir)
            if not teve:
                time.sleep(_POLL_INTERVALO_SEGUNDOS)
        except Exception as e:
            logger.exception("Erro no loop do worker: %s", e)
            time.sleep(_POLL_INTERVALO_SEGUNDOS)


if __name__ == "__main__":
    main()
