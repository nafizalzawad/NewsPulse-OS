-- =============================================================================
-- Live PostgreSQL 17 Verification Script: Migration 0003 Dynamic PR Ad-Ops
-- Verifies inside a rolled-back transaction:
--   1. ad_delivery_ledger BEFORE DELETE trigger blocks deletion
--   2. ad_delivery_ledger BEFORE UPDATE trigger blocks commercial field edits
--   3. ad_delivery_ledger BEFORE UPDATE trigger permits telemetry field edits
--   4. reserve_ad_flight_slot enforces BST daily cap, total cap & EXHAUSTED transition
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_org_id UUID;
  v_brand_id UUID;
  v_cluster_id UUID;
  v_post_id UUID;
  v_adv_id UUID;
  v_kit_id UUID;
  v_camp_id UUID;
  v_flight_id UUID;
  v_ledger_id UUID;
  v_r RECORD;
  v_blocked BOOLEAN;
BEGIN
  INSERT INTO public.organizations (name, slug)
  VALUES ('AdOps Verify Org', 'adops-verify-tmp')
  RETURNING id INTO v_org_id;

  INSERT INTO public.brands (org_id, name, slug)
  VALUES (v_org_id, 'NewsPulse Verify', 'newspulse-verify')
  RETURNING id INTO v_brand_id;

  INSERT INTO public.story_clusters (org_id, canonical_headline, sponsor_safe, safety_confidence)
  VALUES (v_org_id, 'Tech summit opens in Dhaka', TRUE, 0.960)
  RETURNING id INTO v_cluster_id;

  INSERT INTO public.generated_posts (
    org_id, cluster_id, brand_id, token_version,
    editorial_payload_jsonb, fact_audit_jsonb
  )
  VALUES (v_org_id, v_cluster_id, v_brand_id, '2.0.0', '{}'::jsonb, '{}'::jsonb)
  RETURNING id INTO v_post_id;

  INSERT INTO public.pr_advertisers (org_id, client_name, industry_vertical, competitor_block_keywords, competitor_block_keywords_bn)
  VALUES (v_org_id, 'Verify FinTech', 'FINTECH', ARRAY['rivalpay'], ARRAY['রাইভালপে'])
  RETURNING id INTO v_adv_id;

  INSERT INTO public.ad_creative_kits (
    org_id, advertiser_id, kit_name,
    logo_on_dark_svg_url, logo_on_light_svg_url, logo_mono_svg_url,
    brand_accent_hex, surface_tint_hex
  )
  VALUES (
    v_org_id, v_adv_id, 'Main Kit',
    'https://cdn.example.com/dark.svg',
    'https://cdn.example.com/light.svg',
    'https://cdn.example.com/mono.svg',
    '#0EA5E9', '#0F172A'
  )
  RETURNING id INTO v_kit_id;

  INSERT INTO public.ad_campaigns (org_id, advertiser_id, campaign_title, billing_model, contracted_value_bdt, status)
  VALUES (v_org_id, v_adv_id, 'Q4 Launch', 'FIXED_FLIGHT', 250000.00, 'ACTIVE')
  RETURNING id INTO v_camp_id;

  INSERT INTO public.ad_flights (
    org_id, campaign_id, creative_kit_id, inventory_format,
    target_brand_ids, target_platforms, priority_tier, sov_weight,
    start_at_bst, end_at_bst, daily_post_cap, total_post_cap, status
  )
  VALUES (
    v_org_id, v_camp_id, v_kit_id, 'FOOTER_RIBBON',
    ARRAY[v_brand_id], ARRAY['INSTAGRAM'], 1, 100,
    now() - interval '1 hour', now() + interval '7 days',
    2, 2, 'ACTIVE'
  )
  RETURNING id INTO v_flight_id;

  -- Test 1: Atomic reservations (cap = 2 total, 2 daily)
  SELECT * INTO v_r FROM public.reserve_ad_flight_slot(v_flight_id, v_org_id);
  IF NOT v_r.reserved OR v_r.delivered_posts <> 1 OR v_r.new_status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'Test 1a failed: %', v_r;
  END IF;

  SELECT * INTO v_r FROM public.reserve_ad_flight_slot(v_flight_id, v_org_id);
  IF NOT v_r.reserved OR v_r.delivered_posts <> 2 OR v_r.new_status <> 'EXHAUSTED' THEN
    RAISE EXCEPTION 'Test 1b failed (expected EXHAUSTED at cap=2): %', v_r;
  END IF;

  SELECT * INTO v_r FROM public.reserve_ad_flight_slot(v_flight_id, v_org_id);
  IF v_r.reserved THEN
    RAISE EXCEPTION 'Test 1c failed (3rd reservation should be blocked): %', v_r;
  END IF;

  -- Test 2: Insert immutable ledger row
  INSERT INTO public.ad_delivery_ledger (
    org_id, flight_id, creative_kit_id, generated_post_id, brand_id,
    platform, rendered_asset_r2_url, verified_hash
  )
  VALUES (
    v_org_id, v_flight_id, v_kit_id, v_post_id, v_brand_id,
    'INSTAGRAM', 'https://cdn.example.com/renders/ad-1.png', 'sha256:0123456789abcdef'
  )
  RETURNING id INTO v_ledger_id;

  -- Test 3: DELETE must be blocked by BEFORE DELETE trigger
  v_blocked := FALSE;
  BEGIN
    DELETE FROM public.ad_delivery_ledger WHERE id = v_ledger_id;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Test 3 failed: DELETE on ad_delivery_ledger was NOT blocked';
  END IF;

  -- Test 4: UPDATE on immutable commercial field must be blocked
  v_blocked := FALSE;
  BEGIN
    UPDATE public.ad_delivery_ledger SET verified_hash = 'sha256:tampered123456789' WHERE id = v_ledger_id;
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Test 4 failed: UPDATE on verified_hash was NOT blocked';
  END IF;

  -- Test 5: UPDATE on telemetry/publish fields MUST succeed
  UPDATE public.ad_delivery_ledger
  SET live_post_url = 'https://instagram.com/p/verify123',
      published_at = now(),
      reach_24h = 12450,
      impressions_48h = 28900,
      engagement_48h = 1940
  WHERE id = v_ledger_id;

  -- Test 6: Daily cap check with total_post_cap > daily_post_cap
  -- Note: 1 ledger row already exists today from Test 2, so daily_post_cap = 2 allows
  -- exactly 1 more reservation (GREATEST(ledger_today=1, tracked_today=0) = 1 < 2),
  -- then the following call MUST return DAILY_CAP_REACHED.
  UPDATE public.ad_flights
  SET status = 'ACTIVE', delivered_posts = 1, delivered_today = 0,
      daily_post_cap = 2, total_post_cap = 10
  WHERE id = v_flight_id;

  SELECT * INTO v_r FROM public.reserve_ad_flight_slot(v_flight_id, v_org_id);
  IF NOT v_r.reserved OR v_r.delivered_today <> 2 THEN
    RAISE EXCEPTION 'Test 6a failed (expected daily slot 2 reserved): %', v_r;
  END IF;
  SELECT * INTO v_r FROM public.reserve_ad_flight_slot(v_flight_id, v_org_id);
  IF v_r.reserved OR v_r.reason <> 'DAILY_CAP_REACHED' THEN
    RAISE EXCEPTION 'Test 6b failed (expected DAILY_CAP_REACHED): %', v_r;
  END IF;

  RAISE NOTICE 'ALL 6 LIVE ADOPS VERIFICATION TESTS PASSED';
END;
$$;

ROLLBACK;
