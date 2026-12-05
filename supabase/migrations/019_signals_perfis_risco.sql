-- ============================================================
-- Migration 019: Perfis de risco do scanner (Etapa 1 — informativo)
-- Run via: Supabase Dashboard → SQL Editor
-- ============================================================

-- APLICAR ANTES DO DEPLOY DO BACKEND: persist_signals insere todas as colunas
-- num único insert em lote; uma coluna inexistente faz o lote inteiro falhar
-- (o erro só é logado — os sinais do ciclo seriam perdidos em silêncio).
--
-- Formato: {"CONSERVADOR": {"elegivel": bool, "motivos": [str], "ressalvas": [str]},
--           "MODERADO": {...}, "AGRESSIVO": {...}}. NULL em sinais anteriores à Etapa 1.
ALTER TABLE signals ADD COLUMN IF NOT EXISTS perfis_risco JSONB;
