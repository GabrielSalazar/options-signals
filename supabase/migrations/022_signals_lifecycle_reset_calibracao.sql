-- Migração 022: Reinicia o ciclo de vida avaliado pelo modelo antigo (não calibrado)
--
-- Até esta correção, signal_lifecycle.py comparava o prêmio de ENTRADA (book) com um
-- prêmio Black-Scholes(IV de mercado/HV) — o descasamento modelo × book virava
-- "resultado" (ex.: TARGET_2 +209% com o spot parado). Como TARGET_2/STOPPED/EXPIRED
-- são estados finais e não mudam mais, essas marcações ficariam travadas.
--
-- Esta migração devolve a ACTIVE tudo o que já foi avaliado. A próxima execução do job
-- reavalia com o modelo calibrado no prêmio de entrada; sinais vencidos são avaliados
-- pelo fechamento do dia do vencimento.

UPDATE public.signals
SET lifecycle_status = 'ACTIVE',
    resultado_final_pct = NULL,
    status_updated_at = NULL
WHERE status_updated_at IS NOT NULL;
