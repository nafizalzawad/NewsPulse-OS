-- =============================================================================
-- NewsPulse OS v2.0 — Migration 0004: Hardened RLS, RBAC Views & pg_cron Jobs
-- Target: PostgreSQL 17 (Supabase)
-- Strategy: Zero-downtime expand + FORCE RLS across all 18 tenant tables.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Expand social_accounts with proactive 45-day OAuth rotation tracking
-- -----------------------------------------------------------------------------
ALTER TABLE public.social_accounts
  ADD COLUMN IF NOT EXISTS needs_rotation BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS rotation_flagged_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_social_accounts_needs_rotation
  ON public.social_accounts USING btree (org_id, token_expires_at)
  WHERE needs_rotation = TRUE;

-- -----------------------------------------------------------------------------
-- 2. Helper Functions (Exact requested API + strict auth.uid() & least privilege)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.user_org_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT m.org_id
  FROM public.org_members AS m
  WHERE m.user_id = (SELECT auth.uid());
$$;

CREATE OR REPLACE FUNCTION public.user_has_org_role(
  p_org_id UUID,
  p_roles TEXT[]
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.org_members AS m
    WHERE m.org_id = p_org_id
      AND m.user_id = (SELECT auth.uid())
      AND m.role::TEXT = ANY (p_roles)
  );
$$;

REVOKE EXECUTE ON FUNCTION public.user_org_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.user_org_ids() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.user_has_org_role(UUID, TEXT[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.user_has_org_role(UUID, TEXT[]) TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. ENABLE + FORCE ROW LEVEL SECURITY on ALL 18 Application Tables
-- -----------------------------------------------------------------------------
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.org_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_members FORCE ROW LEVEL SECURITY;
ALTER TABLE public.brands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brands FORCE ROW LEVEL SECURITY;
ALTER TABLE public.brand_design_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brand_design_tokens FORCE ROW LEVEL SECURITY;
ALTER TABLE public.news_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news_sources FORCE ROW LEVEL SECURITY;
ALTER TABLE public.social_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_accounts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.raw_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raw_articles FORCE ROW LEVEL SECURITY;
ALTER TABLE public.story_clusters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.story_clusters FORCE ROW LEVEL SECURITY;
ALTER TABLE public.cluster_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cluster_articles FORCE ROW LEVEL SECURITY;
ALTER TABLE public.visual_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visual_assets FORCE ROW LEVEL SECURITY;
ALTER TABLE public.generated_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generated_posts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.publish_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.publish_jobs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.post_analytics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_analytics FORCE ROW LEVEL SECURITY;
ALTER TABLE public.pr_advertisers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pr_advertisers FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ad_creative_kits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_creative_kits FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ad_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_campaigns FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ad_flights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_flights FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ad_delivery_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_delivery_ledger FORCE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 4. Drop previous 0001–0003 policies cleanly before installing unified RBAC
-- -----------------------------------------------------------------------------
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'organizations', 'org_members', 'brands', 'brand_design_tokens',
        'news_sources', 'social_accounts', 'raw_articles', 'story_clusters',
        'cluster_articles', 'visual_assets', 'generated_posts', 'publish_jobs',
        'post_analytics', 'pr_advertisers', 'ad_creative_kits', 'ad_campaigns',
        'ad_flights', 'ad_delivery_ledger'
      )
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
  END LOOP;
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Least-Privilege RBAC Policies
--    VIEWER        : SELECT only within own org
--    EDITOR        : Manage news_sources, pipeline, visual_assets, generated_posts,
--                    brands/tokens, publish_jobs (NO ad_campaigns/social_accounts tokens)
--    AD_OPS        : Manage pr_advertisers, ad_creative_kits, ad_campaigns, ad_flights,
--                    insert/telemetry-update ad_delivery_ledger (NO ledger DELETE)
--    OWNER / ADMIN : Full org-scoped administrative access (NO ledger DELETE)
-- -----------------------------------------------------------------------------

-- organizations
CREATE POLICY organizations_select_member
  ON public.organizations FOR SELECT TO authenticated
  USING (id IN (SELECT public.user_org_ids()));
CREATE POLICY organizations_update_admin
  ON public.organizations FOR UPDATE TO authenticated
  USING ((SELECT public.user_has_org_role(id, ARRAY['OWNER', 'ADMIN'])))
  WITH CHECK ((SELECT public.user_has_org_role(id, ARRAY['OWNER', 'ADMIN'])));

-- org_members
CREATE POLICY org_members_select_member
  ON public.org_members FOR SELECT TO authenticated
  USING (org_id IN (SELECT public.user_org_ids()));
CREATE POLICY org_members_insert_admin
  ON public.org_members FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));
CREATE POLICY org_members_update_admin
  ON public.org_members FOR UPDATE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])))
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));
CREATE POLICY org_members_delete_admin
  ON public.org_members FOR DELETE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));

-- brands
CREATE POLICY brands_select_member
  ON public.brands FOR SELECT TO authenticated
  USING (org_id IN (SELECT public.user_org_ids()));
CREATE POLICY brands_insert_admin
  ON public.brands FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));
CREATE POLICY brands_update_editor
  ON public.brands FOR UPDATE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])))
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])));
CREATE POLICY brands_delete_admin
  ON public.brands FOR DELETE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));

-- brand_design_tokens
CREATE POLICY brand_design_tokens_select_member
  ON public.brand_design_tokens FOR SELECT TO authenticated
  USING (org_id IN (SELECT public.user_org_ids()));
CREATE POLICY brand_design_tokens_insert_editor
  ON public.brand_design_tokens FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])));
CREATE POLICY brand_design_tokens_update_editor
  ON public.brand_design_tokens FOR UPDATE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])))
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])));
CREATE POLICY brand_design_tokens_delete_admin
  ON public.brand_design_tokens FOR DELETE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));

-- news_sources (EDITOR + OWNER/ADMIN)
CREATE POLICY news_sources_select_member
  ON public.news_sources FOR SELECT TO authenticated
  USING (org_id IN (SELECT public.user_org_ids()));
CREATE POLICY news_sources_insert_editor
  ON public.news_sources FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])));
CREATE POLICY news_sources_update_editor
  ON public.news_sources FOR UPDATE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])))
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])));
CREATE POLICY news_sources_delete_editor
  ON public.news_sources FOR DELETE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])));

-- social_accounts (encrypted ciphertexts — strictly OWNER/ADMIN only)
CREATE POLICY social_accounts_select_admin
  ON public.social_accounts FOR SELECT TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));
CREATE POLICY social_accounts_insert_admin
  ON public.social_accounts FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));
CREATE POLICY social_accounts_update_admin
  ON public.social_accounts FOR UPDATE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])))
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));
CREATE POLICY social_accounts_delete_admin
  ON public.social_accounts FOR DELETE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));

-- Safe client-facing view excluding encrypted_access_token, token_iv, token_auth_tag
CREATE OR REPLACE VIEW public.social_accounts_public
WITH (security_invoker = true) AS
SELECT
  id,
  org_id,
  brand_id,
  platform,
  external_account_id,
  account_name,
  token_expires_at,
  status,
  last_rotated_at,
  needs_rotation,
  rotation_flagged_at,
  created_at,
  updated_at
FROM public.social_accounts;

REVOKE ALL ON public.social_accounts_public FROM PUBLIC;
GRANT SELECT ON public.social_accounts_public TO authenticated;

-- raw_articles
CREATE POLICY raw_articles_select_member
  ON public.raw_articles FOR SELECT TO authenticated
  USING (org_id IN (SELECT public.user_org_ids()));
CREATE POLICY raw_articles_insert_editor
  ON public.raw_articles FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])));
CREATE POLICY raw_articles_update_admin
  ON public.raw_articles FOR UPDATE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])))
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));
CREATE POLICY raw_articles_delete_admin
  ON public.raw_articles FOR DELETE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));

-- story_clusters
CREATE POLICY story_clusters_select_member
  ON public.story_clusters FOR SELECT TO authenticated
  USING (org_id IN (SELECT public.user_org_ids()));
CREATE POLICY story_clusters_insert_editor
  ON public.story_clusters FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])));
CREATE POLICY story_clusters_update_editor
  ON public.story_clusters FOR UPDATE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])))
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])));
CREATE POLICY story_clusters_delete_admin
  ON public.story_clusters FOR DELETE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));

-- cluster_articles
CREATE POLICY cluster_articles_select_member
  ON public.cluster_articles FOR SELECT TO authenticated
  USING (org_id IN (SELECT public.user_org_ids()));
CREATE POLICY cluster_articles_insert_editor
  ON public.cluster_articles FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])));
CREATE POLICY cluster_articles_delete_admin
  ON public.cluster_articles FOR DELETE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));

-- visual_assets
CREATE POLICY visual_assets_select_member
  ON public.visual_assets FOR SELECT TO authenticated
  USING (org_id IN (SELECT public.user_org_ids()));
CREATE POLICY visual_assets_insert_editor
  ON public.visual_assets FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])));
CREATE POLICY visual_assets_update_editor
  ON public.visual_assets FOR UPDATE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])))
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])));
CREATE POLICY visual_assets_delete_admin
  ON public.visual_assets FOR DELETE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));

-- generated_posts (EDITOR can approve/reject)
CREATE POLICY generated_posts_select_member
  ON public.generated_posts FOR SELECT TO authenticated
  USING (org_id IN (SELECT public.user_org_ids()));
CREATE POLICY generated_posts_insert_editor
  ON public.generated_posts FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])));
CREATE POLICY generated_posts_update_editor
  ON public.generated_posts FOR UPDATE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])))
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])));
CREATE POLICY generated_posts_delete_admin
  ON public.generated_posts FOR DELETE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));

-- publish_jobs
CREATE POLICY publish_jobs_select_member
  ON public.publish_jobs FOR SELECT TO authenticated
  USING (org_id IN (SELECT public.user_org_ids()));
CREATE POLICY publish_jobs_insert_editor
  ON public.publish_jobs FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])));
CREATE POLICY publish_jobs_update_editor
  ON public.publish_jobs FOR UPDATE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])))
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR'])));
CREATE POLICY publish_jobs_delete_admin
  ON public.publish_jobs FOR DELETE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));

-- post_analytics
CREATE POLICY post_analytics_select_member
  ON public.post_analytics FOR SELECT TO authenticated
  USING (org_id IN (SELECT public.user_org_ids()));
CREATE POLICY post_analytics_insert_admin
  ON public.post_analytics FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));
CREATE POLICY post_analytics_update_admin
  ON public.post_analytics FOR UPDATE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])))
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));
CREATE POLICY post_analytics_delete_admin
  ON public.post_analytics FOR DELETE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN'])));

-- pr_advertisers (AD_OPS + OWNER/ADMIN; EDITOR read-only)
CREATE POLICY pr_advertisers_select_member
  ON public.pr_advertisers FOR SELECT TO authenticated
  USING (org_id IN (SELECT public.user_org_ids()));
CREATE POLICY pr_advertisers_insert_adops
  ON public.pr_advertisers FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS'])));
CREATE POLICY pr_advertisers_update_adops
  ON public.pr_advertisers FOR UPDATE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS'])))
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS'])));
CREATE POLICY pr_advertisers_delete_adops
  ON public.pr_advertisers FOR DELETE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS'])));

-- ad_creative_kits (AD_OPS + OWNER/ADMIN)
CREATE POLICY ad_creative_kits_select_member
  ON public.ad_creative_kits FOR SELECT TO authenticated
  USING (org_id IN (SELECT public.user_org_ids()));
CREATE POLICY ad_creative_kits_insert_adops
  ON public.ad_creative_kits FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS'])));
CREATE POLICY ad_creative_kits_update_adops
  ON public.ad_creative_kits FOR UPDATE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS'])))
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS'])));
CREATE POLICY ad_creative_kits_delete_adops
  ON public.ad_creative_kits FOR DELETE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS'])));

-- ad_campaigns (AD_OPS + OWNER/ADMIN; EDITOR strictly denied writes)
CREATE POLICY ad_campaigns_select_member
  ON public.ad_campaigns FOR SELECT TO authenticated
  USING (org_id IN (SELECT public.user_org_ids()));
CREATE POLICY ad_campaigns_insert_adops
  ON public.ad_campaigns FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS'])));
CREATE POLICY ad_campaigns_update_adops
  ON public.ad_campaigns FOR UPDATE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS'])))
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS'])));
CREATE POLICY ad_campaigns_delete_adops
  ON public.ad_campaigns FOR DELETE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS'])));

-- ad_flights (AD_OPS + OWNER/ADMIN)
CREATE POLICY ad_flights_select_member
  ON public.ad_flights FOR SELECT TO authenticated
  USING (org_id IN (SELECT public.user_org_ids()));
CREATE POLICY ad_flights_insert_adops
  ON public.ad_flights FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS'])));
CREATE POLICY ad_flights_update_adops
  ON public.ad_flights FOR UPDATE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS'])))
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS'])));
CREATE POLICY ad_flights_delete_adops
  ON public.ad_flights FOR DELETE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS'])));

-- ad_delivery_ledger (APPEND-ONLY: ZERO DELETE policy + BEFORE DELETE trigger)
CREATE POLICY ad_delivery_ledger_select_member
  ON public.ad_delivery_ledger FOR SELECT TO authenticated
  USING (org_id IN (SELECT public.user_org_ids()));
CREATE POLICY ad_delivery_ledger_insert_adops
  ON public.ad_delivery_ledger FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS'])));
CREATE POLICY ad_delivery_ledger_update_adops
  ON public.ad_delivery_ledger FOR UPDATE TO authenticated
  USING ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS'])))
  WITH CHECK ((SELECT public.user_has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS'])));

-- -----------------------------------------------------------------------------
-- 6. Automated Scheduling (pg_cron guarded safely)
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
    CREATE EXTENSION IF NOT EXISTS pg_cron;

    -- Idempotent reschedule for flight lifecycle (every 1 minute)
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname = 'newspulse-flight-lifecycle';

    PERFORM cron.schedule(
      'newspulse-flight-lifecycle',
      '* * * * *',
      $job$
        UPDATE public.ad_flights
        SET status = 'ACTIVE'
        WHERE status = 'SCHEDULED'
          AND NOW() >= start_at_bst
          AND NOW() <= end_at_bst;

        UPDATE public.ad_flights
        SET status = 'EXPIRED'
        WHERE status = 'ACTIVE'
          AND NOW() > end_at_bst;
      $job$
    );

    -- Idempotent reschedule for daily 03:00 BST (21:00 UTC) OAuth rotation flag
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname = 'newspulse-social-token-rotation-flag';

    PERFORM cron.schedule(
      'newspulse-social-token-rotation-flag',
      '0 21 * * *',
      $job$
        UPDATE public.social_accounts
        SET needs_rotation = TRUE,
            rotation_flagged_at = COALESCE(rotation_flagged_at, NOW())
        WHERE status = 'ACTIVE'
          AND token_expires_at IS NOT NULL
          AND token_expires_at < NOW() + INTERVAL '15 days'
          AND needs_rotation = FALSE;
      $job$
    );
  ELSE
    RAISE NOTICE 'pg_cron extension not available in this environment — skipping scheduled job creation.';
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    RAISE NOTICE 'pg_cron setup skipped (%). Configure scheduled jobs in Supabase Cloud or external worker.', SQLERRM;
END;
$$;
