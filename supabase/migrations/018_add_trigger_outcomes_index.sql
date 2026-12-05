-- Migration 018: Add critical index on trigger_outcomes.signal_id
-- Created: 2026-08-15
-- Purpose: Improve query performance for signal filtering and joining

-- Add index on signal_id for faster queries
-- Note: CREATE INDEX CONCURRENTLY cannot run inside a transaction block (Supabase CLI/Preview).
CREATE INDEX IF NOT EXISTS idx_trigger_outcomes_signal_id
  ON trigger_outcomes(signal_id);

-- Update table statistics
ANALYZE trigger_outcomes;

-- DOWN: Drop index (if needed to rollback)
-- DROP INDEX IF EXISTS idx_trigger_outcomes_signal_id;
-- ANALYZE trigger_outcomes;
