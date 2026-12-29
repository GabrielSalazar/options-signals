-- ============================================================
-- Migration 024: habilita tipo 'triagem' em laboratorio_execucoes
-- Run via: Supabase Dashboard → SQL Editor (idempotente)
-- ============================================================

DO $$
DECLARE
  constraint_name text;
BEGIN
  SELECT conname INTO constraint_name
  FROM pg_constraint
  WHERE conrelid = 'public.laboratorio_execucoes'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%tipo%';

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.laboratorio_execucoes DROP CONSTRAINT %I', constraint_name);
  END IF;

  ALTER TABLE public.laboratorio_execucoes
    ADD CONSTRAINT laboratorio_execucoes_tipo_check
    CHECK (tipo IN ('backtest', 'robustez', 'triagem'));
END $$;
