-- ============================================================
-- Backfill MANUAL (não é migration — rodar no Supabase SQL Editor)
--
-- Contexto (P-M1): antes do fix, avaliar_filtro_liquidez_shadow()
-- devolvia decisao = 'normal' / motivo = 'execução viável' mesmo
-- quando oi, spread_pct, vxbr e evento_label eram todos desconhecidos
-- (NULL). Isso poluía a telemetria da Fase 4: "sem dado de liquidez"
-- (fase4_monitor_shadow.sql, filtro_liquidez_decisao IS NULL) ficava
-- sempre em 0 e o win-rate por decisão misturava "viável conhecido"
-- com "desconhecido".
--
-- Depois do fix o motor grava NULL nesses casos. Este script corrige
-- as linhas históricas: só toca sinais com decisão 'normal' E ZERO dado
-- de liquidez/evento. Sinais com qualquer dado (ex.: só OI) ficam como
-- estão — a avaliação deles foi legítima.
--
-- Passos: (1) rodar o SELECT de prévia e conferir a contagem;
--         (2) rodar o UPDATE (idempotente — reexecutar não altera nada).
-- ============================================================

-- 1) Prévia: quantas linhas serão afetadas
SELECT count(*) AS linhas_a_corrigir
FROM signals
WHERE filtro_liquidez_decisao = 'normal'
  AND oi IS NULL
  AND spread_pct IS NULL
  AND vxbr IS NULL
  AND evento_label IS NULL;

-- 2) Correção
UPDATE signals
SET filtro_liquidez_decisao = NULL,
    filtro_liquidez_motivo  = NULL
WHERE filtro_liquidez_decisao = 'normal'
  AND oi IS NULL
  AND spread_pct IS NULL
  AND vxbr IS NULL
  AND evento_label IS NULL;
