-- Migração 021: Ciclo de vida automático dos sinais (Fase 3)
-- Idempotente: pode ser executada múltiplas vezes com segurança.

ALTER TABLE public.signals
  ADD COLUMN IF NOT EXISTS lifecycle_status TEXT DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS resultado_final_pct NUMERIC(8, 2),
  ADD COLUMN IF NOT EXISTS status_updated_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_signals_lifecycle_status
  ON public.signals (lifecycle_status);
