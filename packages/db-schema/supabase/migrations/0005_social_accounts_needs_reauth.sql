-- =============================================================================
-- NewsPulse OS v2.0 — Migration 0005: Expand social_accounts status for OAuth
-- Target: PostgreSQL 17 (Supabase)
-- Strategy: Zero-downtime expand-only CHECK constraint update adding
--   'NEEDS_REAUTH' for automated 45-day token rotation failure escalation.
-- Rollback notes: First update any 'NEEDS_REAUTH' rows back to 'EXPIRED', then
--   restore CHECK (status IN ('ACTIVE', 'EXPIRED', 'REVOKED', 'PAUSED')).
-- =============================================================================

ALTER TABLE public.social_accounts
  DROP CONSTRAINT IF EXISTS social_accounts_status_check;

ALTER TABLE public.social_accounts
  ADD CONSTRAINT social_accounts_status_check
  CHECK (status IN ('ACTIVE', 'EXPIRED', 'REVOKED', 'PAUSED', 'NEEDS_REAUTH'))
  NOT VALID;

ALTER TABLE public.social_accounts
  VALIDATE CONSTRAINT social_accounts_status_check;
