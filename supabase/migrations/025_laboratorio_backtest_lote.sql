-- ============================================================
-- Migration 025: Suporte a tipo = 'backtest_lote' (Backtest inteiro e por categorias)
-- Run via: Supabase Dashboard -> SQL Editor (idempotente)
-- ============================================================

DO $$
DECLARE
  con_name text;
BEGIN
  FOR con_name IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'laboratorio_execucoes'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%tipo%'
  LOOP
    EXECUTE format('ALTER TABLE public.laboratorio_execucoes DROP CONSTRAINT %I', con_name);
  END LOOP;
END $$;

ALTER TABLE public.laboratorio_execucoes
  ADD CONSTRAINT laboratorio_execucoes_tipo_check
  CHECK (tipo IN ('backtest', 'robustez', 'triagem', 'backtest_lote'));
