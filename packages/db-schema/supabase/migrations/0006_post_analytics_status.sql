-- =============================================================================
-- NewsPulse OS v2.0 — Migration 0006: Add snapshot_status to post_analytics
-- Target: PostgreSQL 17 (Supabase)
-- Strategy: Zero-downtime expand-only column addition with safe DEFAULT 'CAPTURED'
--   so deleted social posts can be recorded as 'POST_DELETED' cleanly without
--   triggering infinite BullMQ DLQ retries.
-- Rollback notes: ALTER TABLE public.post_analytics DROP COLUMN IF EXISTS snapshot_status;
-- =============================================================================

ALTER TABLE public.post_analytics
  ADD COLUMN IF NOT EXISTS snapshot_status TEXT NOT NULL DEFAULT 'CAPTURED';

ALTER TABLE public.post_analytics
  DROP CONSTRAINT IF EXISTS post_analytics_snapshot_status_check;

ALTER TABLE public.post_analytics
  ADD CONSTRAINT post_analytics_snapshot_status_check
  CHECK (snapshot_status IN ('CAPTURED', 'POST_DELETED', 'UNAVAILABLE'))
  NOT VALID;

ALTER TABLE public.post_analytics
  VALIDATE CONSTRAINT post_analytics_snapshot_status_check;
