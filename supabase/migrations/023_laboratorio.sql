-- ============================================================
-- Migration 023: Laboratório de Ações (execuções, eventos e snapshot)
-- Run via: Supabase Dashboard → SQL Editor (idempotente)
-- ============================================================
--
-- Modelo de segurança (alinhado com 020_rls_endurecimento.sql):
--   * RLS ativado em todas as tabelas novas;
--   * NENHUMA policy para anon/authenticated;
--   * Toda leitura e escrita passa pelo backend/worker via service_role.

CREATE TABLE IF NOT EXISTS public.laboratorio_execucoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('backtest', 'robustez')),
  estrategia text NOT NULL,
  parametros jsonb NOT NULL DEFAULT '{}'::jsonb,
  inicio date NOT NULL,
  fim date NOT NULL,
  capital numeric NOT NULL DEFAULT 100000,
  custos jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'na_fila'
    CHECK (status IN ('na_fila', 'rodando', 'concluida', 'falhou')),
  progresso numeric NOT NULL DEFAULT 0 CHECK (progresso >= 0 AND progresso <= 1),
  resultado jsonb,
  erro text,
  criada_em timestamptz NOT NULL DEFAULT now(),
  iniciada_em timestamptz,
  concluida_em timestamptz
);

CREATE INDEX IF NOT EXISTS idx_laboratorio_execucoes_fila
  ON public.laboratorio_execucoes (status, criada_em);

CREATE TABLE IF NOT EXISTS public.eventos_corporativos (
  id bigserial PRIMARY KEY,
  ticker text NOT NULL,
  data_ex date NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('desdobramento', 'provento')),
  valor numeric NOT NULL CHECK (valor > 0),
  origem text NOT NULL DEFAULT 'yfinance' CHECK (origem IN ('yfinance', 'manual')),
  criado_em timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ticker, data_ex, tipo)
);

CREATE INDEX IF NOT EXISTS idx_eventos_corporativos_ticker_data
  ON public.eventos_corporativos (ticker, data_ex);

CREATE TABLE IF NOT EXISTS public.laboratorio_mercado_snapshot (
  data date PRIMARY KEY,
  payload jsonb NOT NULL,
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- RLS endurecido: sem policies para anon/authenticated (apenas service_role)
ALTER TABLE public.laboratorio_execucoes        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eventos_corporativos         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.laboratorio_mercado_snapshot ENABLE ROW LEVEL SECURITY;
