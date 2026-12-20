-- =============================================================================
-- NewsPulse OS v2.0 — Migration 0001: Core Multi-Tenant Foundation
-- Target: PostgreSQL 16 (Supabase)
-- Strategy: Imperative expand-only initial migration (zero destructive drops)
-- Rollback notes: Drop created tables in reverse FK dependency order, then
--   drop enum public.org_member_role, private helper functions, and schema private.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Required Extensions
-- -----------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "vector";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- -----------------------------------------------------------------------------
-- 2. Non-Exposed Private Schema for RLS Authorization Helpers
--    Prevents infinite RLS recursion on org_members while keeping SECURITY DEFINER
--    helpers completely out of the exposed `public` PostgREST API schema.
-- -----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. Enums & Shared Trigger Function
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'org_member_role'
      AND n.nspname = 'public'
  ) THEN
    CREATE TYPE public.org_member_role AS ENUM (
      'OWNER',
      'ADMIN',
      'EDITOR',
      'AD_OPS',
      'VIEWER'
    );
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Core Multi-Tenant Tables
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 160),
  slug TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  plan_tier TEXT NOT NULL DEFAULT 'FREE'
    CHECK (plan_tier IN ('FREE', 'STARTER', 'PRO', 'ENTERPRISE')),
  daily_ai_budget_usd NUMERIC(10, 2) NOT NULL DEFAULT 10.00
    CHECK (daily_ai_budget_usd >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.org_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.org_member_role NOT NULL DEFAULT 'VIEWER',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT org_members_org_user_unique UNIQUE (org_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.brands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 120),
  slug TEXT NOT NULL CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  language_mode TEXT NOT NULL DEFAULT 'BILINGUAL'
    CHECK (language_mode IN ('BN', 'EN', 'BILINGUAL')),
  editorial_persona_prompt TEXT NOT NULL DEFAULT '',
  active_platforms TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  auto_publish_tier1_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  min_post_interval_minutes INT NOT NULL DEFAULT 35
    CHECK (min_post_interval_minutes >= 5),
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'PAUSED', 'ARCHIVED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT brands_org_slug_unique UNIQUE (org_id, slug),
  -- Supports composite tenant-safe foreign keys from child tables
  CONSTRAINT brands_id_org_unique UNIQUE (id, org_id)
);

CREATE TABLE IF NOT EXISTS public.brand_design_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  brand_id UUID NOT NULL,
  token_version TEXT NOT NULL
    CHECK (token_version ~ '^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)$'),
  tokens_jsonb JSONB NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT brand_design_tokens_brand_org_fk
    FOREIGN KEY (brand_id, org_id)
    REFERENCES public.brands(id, org_id)
    ON DELETE CASCADE,
  CONSTRAINT brand_design_tokens_brand_version_unique UNIQUE (brand_id, token_version)
);

CREATE TABLE IF NOT EXISTS public.news_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 160),
  domain TEXT NOT NULL CHECK (char_length(trim(domain)) >= 3),
  rss_url TEXT CHECK (rss_url IS NULL OR rss_url ~ '^https?://'),
  fallback_scrape_url TEXT CHECK (fallback_scrape_url IS NULL OR fallback_scrape_url ~ '^https?://'),
  language TEXT NOT NULL DEFAULT 'BN'
    CHECK (language IN ('BN', 'EN', 'BILINGUAL')),
  credibility_weight NUMERIC(3, 2) NOT NULL DEFAULT 0.70
    CHECK (credibility_weight >= 0.00 AND credibility_weight <= 1.00),
  consecutive_failures INT NOT NULL DEFAULT 0
    CHECK (consecutive_failures >= 0),
  last_fetched_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT news_sources_org_domain_unique UNIQUE (org_id, domain)
);

CREATE TABLE IF NOT EXISTS public.social_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  brand_id UUID NOT NULL,
  platform TEXT NOT NULL
    CHECK (platform IN ('INSTAGRAM', 'FACEBOOK', 'LINKEDIN', 'X', 'TELEGRAM')),
  external_account_id TEXT NOT NULL CHECK (char_length(trim(external_account_id)) >= 1),
  account_name TEXT NOT NULL CHECK (char_length(trim(account_name)) >= 1),
  encrypted_access_token TEXT NOT NULL,
  token_iv TEXT NOT NULL,
  token_auth_tag TEXT NOT NULL,
  token_expires_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'EXPIRED', 'REVOKED', 'PAUSED')),
  last_rotated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT social_accounts_brand_org_fk
    FOREIGN KEY (brand_id, org_id)
    REFERENCES public.brands(id, org_id)
    ON DELETE CASCADE,
  CONSTRAINT social_accounts_platform_external_unique
    UNIQUE (org_id, platform, external_account_id)
);

-- -----------------------------------------------------------------------------
-- 5. Indexes (btree on every org_id, FK, and hot lookup + partial active index)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_org_members_org_id
  ON public.org_members USING btree (org_id);
CREATE INDEX IF NOT EXISTS idx_org_members_user_id
  ON public.org_members USING btree (user_id);
CREATE INDEX IF NOT EXISTS idx_org_members_user_org_role
  ON public.org_members USING btree (user_id, org_id, role);

CREATE INDEX IF NOT EXISTS idx_brands_org_id
  ON public.brands USING btree (org_id);
CREATE INDEX IF NOT EXISTS idx_brands_status
  ON public.brands USING btree (status);

CREATE INDEX IF NOT EXISTS idx_brand_design_tokens_org_id
  ON public.brand_design_tokens USING btree (org_id);
CREATE INDEX IF NOT EXISTS idx_brand_design_tokens_brand_id
  ON public.brand_design_tokens USING btree (brand_id);
CREATE INDEX IF NOT EXISTS idx_brand_design_tokens_created_by
  ON public.brand_design_tokens USING btree (created_by);

-- Guarantees strictly ONE active design token version per brand (1-click rollback).
CREATE UNIQUE INDEX IF NOT EXISTS uidx_brand_design_tokens_one_active_per_brand
  ON public.brand_design_tokens (brand_id)
  WHERE is_active = TRUE;

CREATE INDEX IF NOT EXISTS idx_news_sources_org_id
  ON public.news_sources USING btree (org_id);
CREATE INDEX IF NOT EXISTS idx_news_sources_active_org
  ON public.news_sources USING btree (org_id, is_active);

CREATE INDEX IF NOT EXISTS idx_social_accounts_org_id
  ON public.social_accounts USING btree (org_id);
CREATE INDEX IF NOT EXISTS idx_social_accounts_brand_id
  ON public.social_accounts USING btree (brand_id);
CREATE INDEX IF NOT EXISTS idx_social_accounts_expires_at
  ON public.social_accounts USING btree (token_expires_at)
  WHERE status = 'ACTIVE';

-- -----------------------------------------------------------------------------
-- 6. updated_at Triggers
-- -----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_organizations_updated_at ON public.organizations;
CREATE TRIGGER trg_organizations_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_org_members_updated_at ON public.org_members;
CREATE TRIGGER trg_org_members_updated_at
  BEFORE UPDATE ON public.org_members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_brands_updated_at ON public.brands;
CREATE TRIGGER trg_brands_updated_at
  BEFORE UPDATE ON public.brands
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_news_sources_updated_at ON public.news_sources;
CREATE TRIGGER trg_news_sources_updated_at
  BEFORE UPDATE ON public.news_sources
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_social_accounts_updated_at ON public.social_accounts;
CREATE TRIGGER trg_social_accounts_updated_at
  BEFORE UPDATE ON public.social_accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 7. Private Tenant Authorization Helpers (for RLS policies)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.is_org_member(target_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.org_members m
    WHERE m.org_id = target_org_id
      AND m.user_id = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION private.has_org_role(
  target_org_id UUID,
  allowed_roles public.org_member_role[]
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.org_members m
    WHERE m.org_id = target_org_id
      AND m.user_id = (SELECT auth.uid())
      AND m.role = ANY (allowed_roles)
  );
$$;

REVOKE EXECUTE ON FUNCTION private.is_org_member(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_org_member(UUID) TO authenticated;
REVOKE EXECUTE ON FUNCTION private.has_org_role(UUID, public.org_member_role[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.has_org_role(UUID, public.org_member_role[]) TO authenticated;

-- -----------------------------------------------------------------------------
-- 8. Row Level Security (MANDATORY on every tenant table)
-- -----------------------------------------------------------------------------
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brand_design_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_accounts ENABLE ROW LEVEL SECURITY;

-- organizations
CREATE POLICY organizations_select_member
  ON public.organizations FOR SELECT
  TO authenticated
  USING (private.is_org_member(id));

CREATE POLICY organizations_update_owner_admin
  ON public.organizations FOR UPDATE
  TO authenticated
  USING (private.has_org_role(id, ARRAY['OWNER', 'ADMIN']::public.org_member_role[]))
  WITH CHECK (private.has_org_role(id, ARRAY['OWNER', 'ADMIN']::public.org_member_role[]));

-- org_members
CREATE POLICY org_members_select_same_org
  ON public.org_members FOR SELECT
  TO authenticated
  USING (private.is_org_member(org_id));

CREATE POLICY org_members_insert_owner_admin
  ON public.org_members FOR INSERT
  TO authenticated
  WITH CHECK (private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN']::public.org_member_role[]));

CREATE POLICY org_members_update_owner_admin
  ON public.org_members FOR UPDATE
  TO authenticated
  USING (private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN']::public.org_member_role[]))
  WITH CHECK (private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN']::public.org_member_role[]));

CREATE POLICY org_members_delete_owner_admin
  ON public.org_members FOR DELETE
  TO authenticated
  USING (private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN']::public.org_member_role[]));

-- brands
CREATE POLICY brands_select_member
  ON public.brands FOR SELECT
  TO authenticated
  USING (private.is_org_member(org_id));

CREATE POLICY brands_insert_owner_admin
  ON public.brands FOR INSERT
  TO authenticated
  WITH CHECK (private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN']::public.org_member_role[]));

CREATE POLICY brands_update_owner_admin_editor
  ON public.brands FOR UPDATE
  TO authenticated
  USING (
    private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])
  )
  WITH CHECK (
    private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])
  );

CREATE POLICY brands_delete_owner_admin
  ON public.brands FOR DELETE
  TO authenticated
  USING (private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN']::public.org_member_role[]));

-- brand_design_tokens (immutable versioned snapshots; only is_active flip by OWNER/ADMIN/EDITOR)
CREATE POLICY brand_design_tokens_select_member
  ON public.brand_design_tokens FOR SELECT
  TO authenticated
  USING (private.is_org_member(org_id));

CREATE POLICY brand_design_tokens_insert_owner_admin_editor
  ON public.brand_design_tokens FOR INSERT
  TO authenticated
  WITH CHECK (
    private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])
  );

CREATE POLICY brand_design_tokens_update_owner_admin_editor
  ON public.brand_design_tokens FOR UPDATE
  TO authenticated
  USING (
    private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])
  )
  WITH CHECK (
    private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])
  );

-- news_sources
CREATE POLICY news_sources_select_member
  ON public.news_sources FOR SELECT
  TO authenticated
  USING (private.is_org_member(org_id));

CREATE POLICY news_sources_insert_owner_admin_editor
  ON public.news_sources FOR INSERT
  TO authenticated
  WITH CHECK (
    private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])
  );

CREATE POLICY news_sources_update_owner_admin_editor
  ON public.news_sources FOR UPDATE
  TO authenticated
  USING (
    private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])
  )
  WITH CHECK (
    private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])
  );

CREATE POLICY news_sources_delete_owner_admin
  ON public.news_sources FOR DELETE
  TO authenticated
  USING (private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN']::public.org_member_role[]));

-- social_accounts (encrypted tokens — strictly OWNER & ADMIN only)
CREATE POLICY social_accounts_select_owner_admin
  ON public.social_accounts FOR SELECT
  TO authenticated
  USING (private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN']::public.org_member_role[]));

CREATE POLICY social_accounts_insert_owner_admin
  ON public.social_accounts FOR INSERT
  TO authenticated
  WITH CHECK (private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN']::public.org_member_role[]));

CREATE POLICY social_accounts_update_owner_admin
  ON public.social_accounts FOR UPDATE
  TO authenticated
  USING (private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN']::public.org_member_role[]))
  WITH CHECK (private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN']::public.org_member_role[]));

CREATE POLICY social_accounts_delete_owner_admin
  ON public.social_accounts FOR DELETE
  TO authenticated
  USING (private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN']::public.org_member_role[]));
