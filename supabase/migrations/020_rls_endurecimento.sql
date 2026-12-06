-- ============================================================
-- Migration 020: endurecimento de RLS (incidente de 2026-12-06)
-- Run via: Supabase Dashboard → SQL Editor (idempotente)
-- ============================================================
--
-- Contexto: a chave secreta do Supabase esteve exposta no JavaScript público
-- do site (NEXT_PUBLIC_SUPABASE_ANON_KEY com valor sb_secret_). Na revisão
-- das policies, a tabela `signals` tinha policies de escrita para PUBLIC
-- (inclusive anon), entre elas "service_role pode inserir" com
-- WITH CHECK (true): qualquer pessoa com a chave pública podia inserir sinais.
--
-- Os DROP POLICY abaixo JÁ FORAM APLICADOS em produção pelo SQL Editor em
-- 2026-12-06. Este arquivo registra o estado no repositório; é idempotente.
--
-- Modelo de acesso:
--   * anon (chave publicável, pública por natureza) só LÊ `signals`;
--   * toda escrita passa pelo backend com a chave secreta (service_role
--     ignora RLS);
--   * as demais tabelas não têm policy para anon/authenticated.

-- RLS ligado em todas as tabelas do app (já estava em produção; garante o
-- mesmo estado em bancos criados a partir das migrações).
ALTER TABLE IF EXISTS public.signals          ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.trigger_outcomes ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.iv_history       ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.telegram_config  ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.option_liquidity ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.calendar_events  ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.backtest_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.strategies       ENABLE ROW LEVEL SECURITY;

-- Policies de escrita abertas a PUBLIC (criadas fora das migrações).
DROP POLICY IF EXISTS "service_role pode inserir"          ON public.signals;
DROP POLICY IF EXISTS "Users can insert their own signals" ON public.signals;
DROP POLICY IF EXISTS "Users can update their own signals" ON public.signals;
DROP POLICY IF EXISTS "Users can delete their own signals" ON public.signals;
-- Leituras duplicadas de anon_read_signals.
DROP POLICY IF EXISTS "Users can view their own signals"   ON public.signals;
DROP POLICY IF EXISTS "anon pode ler sinais"               ON public.signals;

-- Leitura pública de sinais (o site lê com a chave publicável).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'signals'
      AND policyname = 'anon_read_signals'
  ) THEN
    CREATE POLICY anon_read_signals ON public.signals
      FOR SELECT TO anon USING (true);
  END IF;
END $$;

-- Conferência: só devem restar anon_read_signals e service_role_full_access.
-- SELECT policyname, cmd, roles FROM pg_policies
-- WHERE schemaname = 'public' AND tablename = 'signals';
