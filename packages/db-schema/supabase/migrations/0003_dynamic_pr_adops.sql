-- =============================================================================
-- NewsPulse OS v2.0 — Migration 0003: Enterprise Dynamic PR & Ad-Ops Schema
-- Target: PostgreSQL 17 (Supabase)
-- Cross-Contract Note:
--   `ad_flights.inventory_format` defines the 5 v2.0 Enterprise formats:
--   ('FOOTER_RIBBON', 'HEADER_PILL', 'DESK_TAKEOVER', 'CAROUSEL_OUTRO', 'FLASH_TAKEOVER').
--   Follow-up alignment needed in @newspulse/shared-contracts/src/ad-ops.schema.ts.
-- Rollback notes: Drop RPC reserve_ad_flight_slot and ledger triggers/functions,
--   then drop ad_delivery_ledger, ad_flights, ad_campaigns, ad_creative_kits,
--   pr_advertisers in reverse FK dependency order.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. pr_advertisers
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.pr_advertisers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  client_name TEXT NOT NULL CHECK (char_length(trim(client_name)) BETWEEN 2 AND 160),
  industry_vertical TEXT NOT NULL
    CHECK (
      industry_vertical IN (
        'FINTECH',
        'TELCO',
        'FMCG',
        'BANKING',
        'ECOMMERCE',
        'REAL_ESTATE',
        'AUTO',
        'EDTECH',
        'OTHER'
      )
    ),
  competitor_block_keywords TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  competitor_block_keywords_bn TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  active_status BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT pr_advertisers_id_org_unique UNIQUE (id, org_id),
  CONSTRAINT pr_advertisers_org_client_unique UNIQUE (org_id, client_name)
);

CREATE INDEX IF NOT EXISTS idx_pr_advertisers_org_id
  ON public.pr_advertisers USING btree (org_id);
CREATE INDEX IF NOT EXISTS idx_pr_advertisers_comp_kw_en_gin
  ON public.pr_advertisers USING gin (competitor_block_keywords);
CREATE INDEX IF NOT EXISTS idx_pr_advertisers_comp_kw_bn_gin
  ON public.pr_advertisers USING gin (competitor_block_keywords_bn);

DROP TRIGGER IF EXISTS trg_pr_advertisers_updated_at ON public.pr_advertisers;
CREATE TRIGGER trg_pr_advertisers_updated_at
  BEFORE UPDATE ON public.pr_advertisers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. ad_creative_kits (3 required luminance-matched SVG variants)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ad_creative_kits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  advertiser_id UUID NOT NULL,
  kit_name TEXT NOT NULL CHECK (char_length(trim(kit_name)) BETWEEN 2 AND 120),
  version INT NOT NULL DEFAULT 1 CHECK (version >= 1),
  logo_on_dark_svg_url TEXT NOT NULL
    CHECK (logo_on_dark_svg_url ~* '^https://.*\.svg(?:[?#].*)?$'),
  logo_on_light_svg_url TEXT NOT NULL
    CHECK (logo_on_light_svg_url ~* '^https://.*\.svg(?:[?#].*)?$'),
  logo_mono_svg_url TEXT NOT NULL
    CHECK (logo_mono_svg_url ~* '^https://.*\.svg(?:[?#].*)?$'),
  brand_accent_hex TEXT NOT NULL
    CHECK (brand_accent_hex ~ '^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$'),
  surface_tint_hex TEXT NOT NULL
    CHECK (surface_tint_hex ~ '^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$'),
  lockup_label_en TEXT NOT NULL DEFAULT 'PRESENTED BY'
    CHECK (char_length(trim(lockup_label_en)) >= 2),
  lockup_label_bn TEXT NOT NULL DEFAULT 'পরিবেশনায়'
    CHECK (char_length(trim(lockup_label_bn)) >= 2),
  tagline_en TEXT,
  tagline_bn TEXT,
  clearspace_px INT NOT NULL DEFAULT 16 CHECK (clearspace_px >= 8),
  max_logo_height_px INT NOT NULL DEFAULT 46 CHECK (max_logo_height_px BETWEEN 20 AND 72),
  platform_overrides_jsonb JSONB NOT NULL DEFAULT '{}'::jsonb,
  wcag_verified BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ad_creative_kits_advertiser_org_fk
    FOREIGN KEY (advertiser_id, org_id)
    REFERENCES public.pr_advertisers(id, org_id)
    ON DELETE RESTRICT,
  CONSTRAINT ad_creative_kits_id_org_unique UNIQUE (id, org_id),
  CONSTRAINT ad_creative_kits_adv_name_ver_unique UNIQUE (advertiser_id, kit_name, version)
);

CREATE INDEX IF NOT EXISTS idx_ad_creative_kits_org_id
  ON public.ad_creative_kits USING btree (org_id);
CREATE INDEX IF NOT EXISTS idx_ad_creative_kits_advertiser_id
  ON public.ad_creative_kits USING btree (advertiser_id);

DROP TRIGGER IF EXISTS trg_ad_creative_kits_updated_at ON public.ad_creative_kits;
CREATE TRIGGER trg_ad_creative_kits_updated_at
  BEFORE UPDATE ON public.ad_creative_kits
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. ad_campaigns
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ad_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  advertiser_id UUID NOT NULL,
  campaign_title TEXT NOT NULL CHECK (char_length(trim(campaign_title)) BETWEEN 2 AND 160),
  billing_model TEXT NOT NULL
    CHECK (billing_model IN ('FIXED_FLIGHT', 'PER_POST', 'SHARE_OF_VOICE', 'CPM_GUARANTEED')),
  contracted_value_bdt NUMERIC(12, 2) NOT NULL CHECK (contracted_value_bdt >= 0),
  target_impressions BIGINT CHECK (target_impressions IS NULL OR target_impressions >= 0),
  account_manager_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT'
    CHECK (status IN ('DRAFT', 'ACTIVE', 'PAUSED', 'COMPLETED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ad_campaigns_advertiser_org_fk
    FOREIGN KEY (advertiser_id, org_id)
    REFERENCES public.pr_advertisers(id, org_id)
    ON DELETE RESTRICT,
  CONSTRAINT ad_campaigns_id_org_unique UNIQUE (id, org_id)
);

CREATE INDEX IF NOT EXISTS idx_ad_campaigns_org_id
  ON public.ad_campaigns USING btree (org_id);
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_advertiser_id
  ON public.ad_campaigns USING btree (advertiser_id);
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_account_manager_id
  ON public.ad_campaigns USING btree (account_manager_id);
CREATE INDEX IF NOT EXISTS idx_ad_campaigns_org_status
  ON public.ad_campaigns USING btree (org_id, status);

DROP TRIGGER IF EXISTS trg_ad_campaigns_updated_at ON public.ad_campaigns;
CREATE TRIGGER trg_ad_campaigns_updated_at
  BEFORE UPDATE ON public.ad_campaigns
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 4. ad_flights (Targeting, BST scheduling, caps & atomic slot reservation state)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ad_flights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  campaign_id UUID NOT NULL,
  creative_kit_id UUID NOT NULL,
  inventory_format TEXT NOT NULL
    CHECK (
      inventory_format IN (
        'FOOTER_RIBBON',
        'HEADER_PILL',
        'DESK_TAKEOVER',
        'CAROUSEL_OUTRO',
        'FLASH_TAKEOVER'
      )
    ),
  target_brand_ids UUID[] NOT NULL CHECK (cardinality(target_brand_ids) >= 1),
  target_platforms TEXT[] NOT NULL CHECK (cardinality(target_platforms) >= 1),
  included_categories TEXT[] NOT NULL DEFAULT ARRAY['ALL']::TEXT[],
  excluded_categories TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  priority_tier INT NOT NULL CHECK (priority_tier IN (1, 2, 3)),
  sov_weight INT NOT NULL DEFAULT 100 CHECK (sov_weight BETWEEN 1 AND 100),
  start_at_bst TIMESTAMPTZ NOT NULL,
  end_at_bst TIMESTAMPTZ NOT NULL,
  daily_post_cap INT CHECK (daily_post_cap IS NULL OR daily_post_cap >= 1),
  total_post_cap INT CHECK (total_post_cap IS NULL OR total_post_cap >= 1),
  delivered_posts INT NOT NULL DEFAULT 0 CHECK (delivered_posts >= 0),
  -- Tracks in-flight BST-day reservations prior to ledger insert (race protection).
  delivered_today INT NOT NULL DEFAULT 0 CHECK (delivered_today >= 0),
  last_delivery_bst_date DATE,
  last_served_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'SCHEDULED'
    CHECK (status IN ('SCHEDULED', 'ACTIVE', 'PAUSED', 'EXHAUSTED', 'EXPIRED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ad_flights_window_valid CHECK (end_at_bst > start_at_bst),
  CONSTRAINT ad_flights_caps_consistent
    CHECK (daily_post_cap IS NULL OR total_post_cap IS NULL OR daily_post_cap <= total_post_cap),
  CONSTRAINT ad_flights_campaign_org_fk
    FOREIGN KEY (campaign_id, org_id)
    REFERENCES public.ad_campaigns(id, org_id)
    ON DELETE CASCADE,
  CONSTRAINT ad_flights_creative_kit_org_fk
    FOREIGN KEY (creative_kit_id, org_id)
    REFERENCES public.ad_creative_kits(id, org_id)
    ON DELETE RESTRICT,
  CONSTRAINT ad_flights_id_org_unique UNIQUE (id, org_id)
);

CREATE INDEX IF NOT EXISTS idx_ad_flights_org_id
  ON public.ad_flights USING btree (org_id);
CREATE INDEX IF NOT EXISTS idx_ad_flights_campaign_id
  ON public.ad_flights USING btree (campaign_id);
CREATE INDEX IF NOT EXISTS idx_ad_flights_creative_kit_id
  ON public.ad_flights USING btree (creative_kit_id);

-- GIN indexes for array-based targeting filters
CREATE INDEX IF NOT EXISTS idx_ad_flights_target_brand_ids_gin
  ON public.ad_flights USING gin (target_brand_ids);
CREATE INDEX IF NOT EXISTS idx_ad_flights_target_platforms_gin
  ON public.ad_flights USING gin (target_platforms);
CREATE INDEX IF NOT EXISTS idx_ad_flights_included_categories_gin
  ON public.ad_flights USING gin (included_categories);

-- Hot eligibility lookup index strictly for active flights
CREATE INDEX IF NOT EXISTS idx_ad_flights_active_eligibility
  ON public.ad_flights USING btree (org_id, status, priority_tier, start_at_bst, end_at_bst)
  WHERE status = 'ACTIVE';

DROP TRIGGER IF EXISTS trg_ad_flights_updated_at ON public.ad_flights;
CREATE TRIGGER trg_ad_flights_updated_at
  BEFORE UPDATE ON public.ad_flights
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. ad_delivery_ledger (IMMUTABLE AUDIT LOG)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ad_delivery_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  flight_id UUID NOT NULL,
  creative_kit_id UUID NOT NULL,
  generated_post_id UUID NOT NULL,
  publish_job_id UUID,
  brand_id UUID NOT NULL,
  platform TEXT NOT NULL CHECK (char_length(trim(platform)) >= 1),
  rendered_asset_r2_url TEXT NOT NULL CHECK (rendered_asset_r2_url ~ '^https://'),
  live_post_url TEXT CHECK (live_post_url IS NULL OR live_post_url ~ '^https?://'),
  published_at TIMESTAMPTZ,
  reach_24h INT CHECK (reach_24h IS NULL OR reach_24h >= 0),
  impressions_48h INT CHECK (impressions_48h IS NULL OR impressions_48h >= 0),
  engagement_48h INT CHECK (engagement_48h IS NULL OR engagement_48h >= 0),
  verified_hash TEXT NOT NULL CHECK (char_length(trim(verified_hash)) >= 16),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ad_delivery_ledger_flight_org_fk
    FOREIGN KEY (flight_id, org_id)
    REFERENCES public.ad_flights(id, org_id)
    ON DELETE RESTRICT,
  CONSTRAINT ad_delivery_ledger_kit_org_fk
    FOREIGN KEY (creative_kit_id, org_id)
    REFERENCES public.ad_creative_kits(id, org_id)
    ON DELETE RESTRICT,
  CONSTRAINT ad_delivery_ledger_post_org_fk
    FOREIGN KEY (generated_post_id, org_id)
    REFERENCES public.generated_posts(id, org_id)
    ON DELETE RESTRICT,
  CONSTRAINT ad_delivery_ledger_publish_job_org_fk
    FOREIGN KEY (publish_job_id, org_id)
    REFERENCES public.publish_jobs(id, org_id)
    ON DELETE SET NULL (publish_job_id),
  CONSTRAINT ad_delivery_ledger_brand_org_fk
    FOREIGN KEY (brand_id, org_id)
    REFERENCES public.brands(id, org_id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_ad_delivery_ledger_org_id
  ON public.ad_delivery_ledger USING btree (org_id);
CREATE INDEX IF NOT EXISTS idx_ad_delivery_ledger_flight_created
  ON public.ad_delivery_ledger USING btree (flight_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ad_delivery_ledger_creative_kit_id
  ON public.ad_delivery_ledger USING btree (creative_kit_id);
CREATE INDEX IF NOT EXISTS idx_ad_delivery_ledger_generated_post_id
  ON public.ad_delivery_ledger USING btree (generated_post_id);
CREATE INDEX IF NOT EXISTS idx_ad_delivery_ledger_publish_job_id
  ON public.ad_delivery_ledger USING btree (publish_job_id);
CREATE INDEX IF NOT EXISTS idx_ad_delivery_ledger_brand_id
  ON public.ad_delivery_ledger USING btree (brand_id);

-- Immutability Trigger A: Hard-block DELETE
CREATE OR REPLACE FUNCTION public.prevent_ad_delivery_ledger_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'ad_delivery_ledger is immutable: DELETE is prohibited (ledger_id=%)', OLD.id
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS trg_ad_delivery_ledger_no_delete ON public.ad_delivery_ledger;
CREATE TRIGGER trg_ad_delivery_ledger_no_delete
  BEFORE DELETE ON public.ad_delivery_ledger
  FOR EACH ROW EXECUTE FUNCTION public.prevent_ad_delivery_ledger_delete();

-- Immutability Trigger B: Allow UPDATE ONLY on post-publish telemetry fields
CREATE OR REPLACE FUNCTION public.enforce_ad_delivery_ledger_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF (NEW.id IS DISTINCT FROM OLD.id)
    OR (NEW.org_id IS DISTINCT FROM OLD.org_id)
    OR (NEW.flight_id IS DISTINCT FROM OLD.flight_id)
    OR (NEW.creative_kit_id IS DISTINCT FROM OLD.creative_kit_id)
    OR (NEW.generated_post_id IS DISTINCT FROM OLD.generated_post_id)
    OR (NEW.brand_id IS DISTINCT FROM OLD.brand_id)
    OR (NEW.platform IS DISTINCT FROM OLD.platform)
    OR (NEW.rendered_asset_r2_url IS DISTINCT FROM OLD.rendered_asset_r2_url)
    OR (NEW.verified_hash IS DISTINCT FROM OLD.verified_hash)
    OR (NEW.created_at IS DISTINCT FROM OLD.created_at)
  THEN
    RAISE EXCEPTION
      'ad_delivery_ledger commercial fields are immutable (only publish_job_id, live_post_url, published_at, reach_24h, impressions_48h, engagement_48h may be updated; ledger_id=%)',
      OLD.id
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ad_delivery_ledger_immutable_commercial ON public.ad_delivery_ledger;
CREATE TRIGGER trg_ad_delivery_ledger_immutable_commercial
  BEFORE UPDATE ON public.ad_delivery_ledger
  FOR EACH ROW EXECUTE FUNCTION public.enforce_ad_delivery_ledger_immutability();

-- -----------------------------------------------------------------------------
-- 6. Atomic Lock-Safe Slot Reservation RPC (SELECT ... FOR UPDATE)
--    Serializes concurrent BullMQ workers per flight row to prevent over-delivery.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reserve_ad_flight_slot(
  p_flight_id UUID,
  p_org_id UUID
)
RETURNS TABLE (
  reserved BOOLEAN,
  flight_id UUID,
  reason TEXT,
  delivered_posts INT,
  delivered_today INT,
  new_status TEXT
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_flight public.ad_flights%ROWTYPE;
  v_now TIMESTAMPTZ := now();
  v_bst_today DATE := (v_now AT TIME ZONE 'Asia/Dhaka')::DATE;
  v_ledger_today INT := 0;
  v_tracked_today INT := 0;
  v_effective_today INT := 0;
  v_new_delivered INT;
  v_new_today INT;
  v_new_status TEXT;
BEGIN
  -- Row-level pessimistic lock prevents concurrent over-delivery race conditions.
  SELECT *
  INTO v_flight
  FROM public.ad_flights
  WHERE id = p_flight_id
    AND org_id = p_org_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT FALSE, p_flight_id, 'FLIGHT_NOT_FOUND'::TEXT, 0, 0, 'MISSING'::TEXT;
    RETURN;
  END IF;

  IF v_flight.status <> 'ACTIVE' THEN
    RETURN QUERY SELECT FALSE, v_flight.id, 'FLIGHT_NOT_ACTIVE'::TEXT,
      v_flight.delivered_posts, v_flight.delivered_today, v_flight.status;
    RETURN;
  END IF;

  IF v_now < v_flight.start_at_bst OR v_now > v_flight.end_at_bst THEN
    IF v_now > v_flight.end_at_bst THEN
      UPDATE public.ad_flights
      SET status = 'EXPIRED'
      WHERE id = v_flight.id AND org_id = p_org_id;
      v_flight.status := 'EXPIRED';
    END IF;
    RETURN QUERY SELECT FALSE, v_flight.id, 'OUTSIDE_FLIGHT_WINDOW'::TEXT,
      v_flight.delivered_posts, v_flight.delivered_today, v_flight.status;
    RETURN;
  END IF;

  -- Check total campaign flight cap
  IF v_flight.total_post_cap IS NOT NULL AND v_flight.delivered_posts >= v_flight.total_post_cap THEN
    UPDATE public.ad_flights
    SET status = 'EXHAUSTED'
    WHERE id = v_flight.id AND org_id = p_org_id;
    RETURN QUERY SELECT FALSE, v_flight.id, 'TOTAL_CAP_REACHED'::TEXT,
      v_flight.delivered_posts, v_flight.delivered_today, 'EXHAUSTED'::TEXT;
    RETURN;
  END IF;

  -- Check daily cap strictly in Asia/Dhaka (BST, UTC+6) calendar day boundary.
  -- Takes GREATEST of ledger count and in-flight reserved counter to eliminate
  -- the reservation-to-ledger insert gap under concurrent BullMQ workers.
  SELECT COUNT(*)::INT
  INTO v_ledger_today
  FROM public.ad_delivery_ledger l
  WHERE l.flight_id = v_flight.id
    AND l.org_id = p_org_id
    AND (l.created_at AT TIME ZONE 'Asia/Dhaka')::DATE = v_bst_today;

  IF v_flight.last_delivery_bst_date IS NOT DISTINCT FROM v_bst_today THEN
    v_tracked_today := v_flight.delivered_today;
  ELSE
    v_tracked_today := 0;
  END IF;

  v_effective_today := GREATEST(v_ledger_today, v_tracked_today);

  IF v_flight.daily_post_cap IS NOT NULL AND v_effective_today >= v_flight.daily_post_cap THEN
    RETURN QUERY SELECT FALSE, v_flight.id, 'DAILY_CAP_REACHED'::TEXT,
      v_flight.delivered_posts, v_effective_today, v_flight.status;
    RETURN;
  END IF;

  v_new_delivered := v_flight.delivered_posts + 1;
  v_new_today := v_effective_today + 1;
  v_new_status := CASE
    WHEN v_flight.total_post_cap IS NOT NULL AND v_new_delivered >= v_flight.total_post_cap
      THEN 'EXHAUSTED'
    ELSE v_flight.status
  END;

  UPDATE public.ad_flights
  SET delivered_posts = v_new_delivered,
      delivered_today = v_new_today,
      last_delivery_bst_date = v_bst_today,
      last_served_at = v_now,
      status = v_new_status
  WHERE id = v_flight.id
    AND org_id = p_org_id;

  RETURN QUERY SELECT TRUE, v_flight.id, 'RESERVED'::TEXT,
    v_new_delivered, v_new_today, v_new_status;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reserve_ad_flight_slot(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reserve_ad_flight_slot(UUID, UUID) TO authenticated;

-- -----------------------------------------------------------------------------
-- 7. Row Level Security (MANDATORY on all 5 tables)
-- -----------------------------------------------------------------------------
ALTER TABLE public.pr_advertisers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_creative_kits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_flights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_delivery_ledger ENABLE ROW LEVEL SECURITY;

-- pr_advertisers
CREATE POLICY pr_advertisers_select_member
  ON public.pr_advertisers FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(org_id)));
CREATE POLICY pr_advertisers_insert_adops
  ON public.pr_advertisers FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS']::public.org_member_role[])));
CREATE POLICY pr_advertisers_update_adops
  ON public.pr_advertisers FOR UPDATE TO authenticated
  USING ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS']::public.org_member_role[])))
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS']::public.org_member_role[])));
CREATE POLICY pr_advertisers_delete_admin
  ON public.pr_advertisers FOR DELETE TO authenticated
  USING ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN']::public.org_member_role[])));

-- ad_creative_kits
CREATE POLICY ad_creative_kits_select_member
  ON public.ad_creative_kits FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(org_id)));
CREATE POLICY ad_creative_kits_insert_adops
  ON public.ad_creative_kits FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS']::public.org_member_role[])));
CREATE POLICY ad_creative_kits_update_adops
  ON public.ad_creative_kits FOR UPDATE TO authenticated
  USING ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS']::public.org_member_role[])))
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS']::public.org_member_role[])));

-- ad_campaigns
CREATE POLICY ad_campaigns_select_member
  ON public.ad_campaigns FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(org_id)));
CREATE POLICY ad_campaigns_insert_adops
  ON public.ad_campaigns FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS']::public.org_member_role[])));
CREATE POLICY ad_campaigns_update_adops
  ON public.ad_campaigns FOR UPDATE TO authenticated
  USING ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS']::public.org_member_role[])))
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS']::public.org_member_role[])));

-- ad_flights
CREATE POLICY ad_flights_select_member
  ON public.ad_flights FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(org_id)));
CREATE POLICY ad_flights_insert_adops
  ON public.ad_flights FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS']::public.org_member_role[])));
CREATE POLICY ad_flights_update_adops
  ON public.ad_flights FOR UPDATE TO authenticated
  USING ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS']::public.org_member_role[])))
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS']::public.org_member_role[])));

-- ad_delivery_ledger (NO DELETE policy — append-only immutable audit log)
CREATE POLICY ad_delivery_ledger_select_member
  ON public.ad_delivery_ledger FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(org_id)));
CREATE POLICY ad_delivery_ledger_insert_adops
  ON public.ad_delivery_ledger FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS']::public.org_member_role[])));
CREATE POLICY ad_delivery_ledger_update_adops
  ON public.ad_delivery_ledger FOR UPDATE TO authenticated
  USING ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS']::public.org_member_role[])))
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'AD_OPS']::public.org_member_role[])));
