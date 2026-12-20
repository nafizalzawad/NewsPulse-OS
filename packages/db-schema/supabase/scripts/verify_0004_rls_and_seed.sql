-- =============================================================================
-- Live Cross-Tenant & RBAC RLS Penetration Test (Rolled Back Cleanly)
-- Run after `supabase db reset`:
--   psql "$DATABASE_URL" -f packages/db-schema/supabase/scripts/verify_0004_rls_and_seed.sql
-- =============================================================================

BEGIN;

DO $$
DECLARE
  v_org_a CONSTANT UUID := 'a0000000-0000-4000-8000-000000000001';
  v_org_b CONSTANT UUID := 'b0000000-0000-4000-8000-000000000001';
  v_brand_a CONSTANT UUID := 'a1000000-0000-4000-8000-000000000001';
  v_u_viewer UUID := 'c0000000-0000-4000-8000-000000000001';
  v_u_editor UUID := 'c0000000-0000-4000-8000-000000000002';
  v_u_adops  UUID := 'c0000000-0000-4000-8000-000000000003';
  v_u_rival  UUID := 'c0000000-0000-4000-8000-000000000004';
  v_count INT;
  v_blocked BOOLEAN;
BEGIN
  -- Create synthetic auth.users + memberships (rolled back at end)
  INSERT INTO auth.users (id, email, aud, role)
  VALUES
    (v_u_viewer, 'viewer@dhakapulse.test', 'authenticated', 'authenticated'),
    (v_u_editor, 'editor@dhakapulse.test', 'authenticated', 'authenticated'),
    (v_u_adops,  'adops@dhakapulse.test',  'authenticated', 'authenticated'),
    (v_u_rival,  'rival@rivalmedia.test',  'authenticated', 'authenticated');

  INSERT INTO public.org_members (org_id, user_id, role)
  VALUES
    (v_org_a, v_u_viewer, 'VIEWER'),
    (v_org_a, v_u_editor, 'EDITOR'),
    (v_org_a, v_u_adops,  'AD_OPS'),
    (v_org_b, v_u_rival,  'OWNER');

  -- 1. Check social_accounts_public excludes ciphertext columns
  SELECT COUNT(*) INTO v_count
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'social_accounts_public'
    AND column_name IN ('encrypted_access_token', 'token_iv', 'token_auth_tag');
  IF v_count <> 0 THEN
    RAISE EXCEPTION 'FAIL: social_accounts_public leaked % ciphertext column(s)', v_count;
  END IF;

  -- 2. Verify Org B OWNER sees ZERO Org A rows
  EXECUTE format('SET LOCAL request.jwt.claims = %L', json_build_object('sub', v_u_rival, 'role', 'authenticated')::text);
  SET LOCAL ROLE authenticated;

  SELECT COUNT(*) INTO v_count FROM public.brands WHERE org_id = v_org_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL: Cross-tenant leak on brands (% rows)', v_count; END IF;

  SELECT COUNT(*) INTO v_count FROM public.news_sources WHERE org_id = v_org_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL: Cross-tenant leak on news_sources (% rows)', v_count; END IF;

  SELECT COUNT(*) INTO v_count FROM public.ad_flights WHERE org_id = v_org_a;
  IF v_count <> 0 THEN RAISE EXCEPTION 'FAIL: Cross-tenant leak on ad_flights (% rows)', v_count; END IF;

  -- 3. Verify VIEWER can SELECT Org A news_sources (8) but CANNOT INSERT
  RESET ROLE;
  EXECUTE format('SET LOCAL request.jwt.claims = %L', json_build_object('sub', v_u_viewer, 'role', 'authenticated')::text);
  SET LOCAL ROLE authenticated;

  SELECT COUNT(*) INTO v_count FROM public.news_sources;
  IF v_count <> 8 THEN RAISE EXCEPTION 'FAIL: VIEWER expected 8 news_sources, got %', v_count; END IF;

  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.news_sources (org_id, name, domain, language)
    VALUES (v_org_a, 'Blocked Source', 'blocked.test', 'EN');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL: VIEWER was allowed to INSERT news_sources'; END IF;

  -- 4. Verify EDITOR can INSERT news_sources but CANNOT INSERT ad_campaigns or social_accounts
  RESET ROLE;
  EXECUTE format('SET LOCAL request.jwt.claims = %L', json_build_object('sub', v_u_editor, 'role', 'authenticated')::text);
  SET LOCAL ROLE authenticated;

  INSERT INTO public.news_sources (org_id, name, domain, language)
  VALUES (v_org_a, 'Editor Allowed', 'editor-allowed.test', 'EN');

  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.ad_campaigns (org_id, advertiser_id, campaign_title, billing_model, contracted_value_bdt)
    VALUES (v_org_a, 'a4000000-0000-4000-8000-000000000001', 'Illegal', 'PER_POST', 100.00);
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL: EDITOR was allowed to INSERT ad_campaigns'; END IF;

  v_blocked := FALSE;
  BEGIN
    INSERT INTO public.social_accounts (
      org_id, brand_id, platform, external_account_id, account_name,
      encrypted_access_token, token_iv, token_auth_tag
    )
    VALUES (v_org_a, v_brand_a, 'TELEGRAM', '999', 'Illegal', 'ct', 'iv', 'tag');
  EXCEPTION WHEN insufficient_privilege THEN
    v_blocked := TRUE;
  END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'FAIL: EDITOR was allowed to INSERT social_accounts'; END IF;

  -- 5. Verify AD_OPS can manage ad_campaigns and sees 3 seeded flights (60/40 + Flash)
  RESET ROLE;
  EXECUTE format('SET LOCAL request.jwt.claims = %L', json_build_object('sub', v_u_adops, 'role', 'authenticated')::text);
  SET LOCAL ROLE authenticated;

  SELECT COUNT(*) INTO v_count FROM public.ad_flights WHERE org_id = v_org_a;
  IF v_count <> 3 THEN RAISE EXCEPTION 'FAIL: AD_OPS expected 3 seeded flights, got %', v_count; END IF;

  INSERT INTO public.ad_campaigns (org_id, advertiser_id, campaign_title, billing_model, contracted_value_bdt)
  VALUES (v_org_a, 'a4000000-0000-4000-8000-000000000001', 'AdOps Allowed', 'PER_POST', 5000.00);

  RESET ROLE;
  RAISE NOTICE 'ALL 5 LIVE CROSS-TENANT & RBAC RLS PENTESTS PASSED';
END;
$$;

ROLLBACK;
