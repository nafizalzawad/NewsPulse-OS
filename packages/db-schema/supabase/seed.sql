-- =============================================================================
-- NewsPulse OS v2.0 — Realistic Bangladesh Seed Fixtures (Idempotent)
-- Purpose: Local development & cross-tenant RLS penetration testing.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Two Isolated Organizations (Org A vs Org B for RLS pentesting)
-- -----------------------------------------------------------------------------
INSERT INTO public.organizations (id, name, slug, plan_tier, daily_ai_budget_usd)
VALUES
  ('a0000000-0000-4000-8000-000000000001', 'Dhaka Pulse Media', 'dhaka-pulse-media', 'PRO', 25.00),
  ('b0000000-0000-4000-8000-000000000001', 'Rival Test Media', 'rival-test-media', 'STARTER', 10.00)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2. Org A Flagship Brand: business-pulse-bd (BILINGUAL)
-- -----------------------------------------------------------------------------
INSERT INTO public.brands (
  id, org_id, name, slug, language_mode, editorial_persona_prompt,
  active_platforms, auto_publish_tier1_enabled, min_post_interval_minutes, status
)
VALUES (
  'a1000000-0000-4000-8000-000000000001',
  'a0000000-0000-4000-8000-000000000001',
  'Business Pulse BD',
  'business-pulse-bd',
  'BILINGUAL',
  'Authoritative, concise Bangladesh business, macroeconomy, and tech newsroom voice. Neutral factual reporting only.',
  ARRAY['INSTAGRAM', 'FACEBOOK', 'LINKEDIN', 'X', 'TELEGRAM'],
  FALSE,
  35,
  'ACTIVE'
)
ON CONFLICT (id) DO NOTHING;

-- Complete v2.0 brand_design_tokens payload (token_version = 2.4.0)
INSERT INTO public.brand_design_tokens (
  id, org_id, brand_id, token_version, tokens_jsonb, is_active
)
VALUES (
  'a2000000-0000-4000-8000-000000000001',
  'a0000000-0000-4000-8000-000000000001',
  'a1000000-0000-4000-8000-000000000001',
  '2.4.0',
  '{
    "brand_slug": "business-pulse-bd",
    "token_version": "2.4.0",
    "style_archetype": "financial-paper",
    "surfaces": {
      "canvas_bg": "#0B0F17",
      "card_surface": "#111827",
      "elevated_surface": "rgba(17, 24, 39, 0.94)",
      "scrim_stops": [
        "rgba(11, 15, 23, 0.00)",
        "rgba(11, 15, 23, 0.16)",
        "rgba(11, 15, 23, 0.42)",
        "rgba(11, 15, 23, 0.76)",
        "rgba(11, 15, 23, 0.97)"
      ],
      "hairline": "rgba(255, 255, 255, 0.14)"
    },
    "ink": {
      "primary": "#F8FAFC",
      "secondary": "#CBD5E1",
      "muted": "#94A3B8",
      "inverse": "#0B0F17"
    },
    "brand_accent": {
      "primary": "#D97706",
      "secondary": "#0EA5E9",
      "breaking": "#DC2626"
    },
    "typography": {
      "bangla_display_family": "Li Ador Noirrit",
      "bangla_body_family": "Hind Siliguri",
      "latin_display_family": "Newsreader",
      "latin_body_family": "Plus Jakarta Sans",
      "mono_family": "Space Grotesk",
      "headline_min_px": 28,
      "headline_max_px": 62,
      "body_px": 22,
      "line_height_bn": 1.38,
      "line_height_en": 1.24,
      "letter_spacing_bn_px": 0
    },
    "geometry": {
      "outer_padding_px": 48,
      "inner_gap_px": 20,
      "border_radius_px": 10,
      "hairline_width_px": 1,
      "grain_opacity": 0.025
    },
    "platform_surface_map": {
      "ig_magazine_4_5_v2": { "width_px": 1080, "height_px": 1350, "safe_top_px": 48, "safe_bottom_px": 90, "ad_slot_height_px": 96, "min_contrast_ratio": 4.5 },
      "ig_carousel_4_5_v2": { "width_px": 1080, "height_px": 1350, "safe_top_px": 48, "safe_bottom_px": 90, "ad_slot_height_px": 88, "min_contrast_ratio": 4.5 },
      "fb_feed_4_5_v2": { "width_px": 1080, "height_px": 1350, "safe_top_px": 48, "safe_bottom_px": 48, "ad_slot_height_px": 96, "min_contrast_ratio": 4.5 },
      "fb_breaking_1_1_v2": { "width_px": 1080, "height_px": 1080, "safe_top_px": 40, "safe_bottom_px": 40, "ad_slot_height_px": 88, "min_contrast_ratio": 4.5 },
      "li_editorial_paper_4_5_v2": { "width_px": 1080, "height_px": 1350, "safe_top_px": 56, "safe_bottom_px": 56, "ad_slot_height_px": 92, "min_contrast_ratio": 4.5 },
      "x_split_pane_16_9_v2": { "width_px": 1600, "height_px": 900, "safe_top_px": 40, "safe_bottom_px": 40, "ad_slot_height_px": 76, "min_contrast_ratio": 4.5 },
      "story_vertical_9_16_v2": { "width_px": 1080, "height_px": 1920, "safe_top_px": 250, "safe_bottom_px": 340, "ad_slot_height_px": 104, "min_contrast_ratio": 4.5 },
      "telegram_card_16_9_v2": { "width_px": 1280, "height_px": 720, "safe_top_px": 36, "safe_bottom_px": 36, "ad_slot_height_px": 72, "min_contrast_ratio": 7.0 }
    }
  }'::jsonb,
  TRUE
)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 3. Eight Bangladeshi News Sources (Org A)
-- -----------------------------------------------------------------------------
INSERT INTO public.news_sources (
  id, org_id, name, domain, rss_url, fallback_scrape_url, language, credibility_weight, is_active
)
VALUES
  ('a3000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000001', 'Prothom Alo', 'prothomalo.com', 'https://www.prothomalo.com/feed/', 'https://www.prothomalo.com/business', 'BN', 0.92, TRUE),
  ('a3000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000001', 'The Daily Star', 'thedailystar.net', 'https://www.thedailystar.net/business/rss.xml', 'https://www.thedailystar.net/business', 'EN', 0.94, TRUE),
  ('a3000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000001', 'The Business Standard', 'tbsnews.net', 'https://www.tbsnews.net/rss.xml', 'https://www.tbsnews.net/economy', 'EN', 0.90, TRUE),
  ('a3000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000001', 'Bonik Barta', 'bonikbarta.net', 'https://bonikbarta.net/rss', 'https://bonikbarta.net/economy', 'BN', 0.89, TRUE),
  ('a3000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000001', 'Dhaka Tribune', 'dhakatribune.com', 'https://www.dhakatribune.com/feed/business', 'https://www.dhakatribune.com/business', 'EN', 0.88, TRUE),
  ('a3000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000001', 'bdnews24', 'bdnews24.com', 'https://bdnews24.com/?widgetName=rssfeed&widgetId=1150&getXmlFeed=true', 'https://bdnews24.com/business', 'BILINGUAL', 0.87, TRUE),
  ('a3000000-0000-4000-8000-000000000007', 'a0000000-0000-4000-8000-000000000001', 'Somoy News', 'somoynews.tv', 'https://www.somoynews.tv/feed', 'https://www.somoynews.tv/pages/business', 'BN', 0.82, TRUE),
  ('a3000000-0000-4000-8000-000000000008', 'a0000000-0000-4000-8000-000000000001', 'The Financial Express', 'thefinancialexpress.com.bd', 'https://thefinancialexpress.com.bd/feed', 'https://thefinancialexpress.com.bd/economy', 'EN', 0.91, TRUE)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 4. Mock PR Advertisers: bKash & Grameenphone (with EN/BN competitor blocks)
-- -----------------------------------------------------------------------------
INSERT INTO public.pr_advertisers (
  id, org_id, client_name, industry_vertical,
  competitor_block_keywords, competitor_block_keywords_bn, active_status
)
VALUES
  (
    'a4000000-0000-4000-8000-000000000001',
    'a0000000-0000-4000-8000-000000000001',
    'bKash',
    'FINTECH',
    ARRAY['Nagad', 'Rocket', 'Upay'],
    ARRAY['নগদ', 'রকেট', 'উপায়'],
    TRUE
  ),
  (
    'a4000000-0000-4000-8000-000000000002',
    'a0000000-0000-4000-8000-000000000001',
    'Grameenphone',
    'TELCO',
    ARRAY['Robi', 'Banglalink', 'Airtel'],
    ARRAY['রবি', 'বাংলালিংক'],
    TRUE
  )
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 5. Multi-Variant SVG Creative Kits (WCAG verified placeholder CDN assets)
-- -----------------------------------------------------------------------------
INSERT INTO public.ad_creative_kits (
  id, org_id, advertiser_id, kit_name, version,
  logo_on_dark_svg_url, logo_on_light_svg_url, logo_mono_svg_url,
  brand_accent_hex, surface_tint_hex, lockup_label_en, lockup_label_bn,
  tagline_en, tagline_bn, clearspace_px, max_logo_height_px, wcag_verified, active
)
VALUES
  (
    'a5000000-0000-4000-8000-000000000001',
    'a0000000-0000-4000-8000-000000000001',
    'a4000000-0000-4000-8000-000000000001',
    'bKash Brand Lockup v2',
    1,
    'https://assets.newspulse.example/sponsors/bkash/logo-on-dark.svg',
    'https://assets.newspulse.example/sponsors/bkash/logo-on-light.svg',
    'https://assets.newspulse.example/sponsors/bkash/logo-mono.svg',
    '#E2136E',
    '#1F0814',
    'PRESENTED BY',
    'পরিবেশনায়',
    'Simple, secure digital payments',
    'সহজ ও নিরাপদ ডিজিটাল লেনদেন',
    16,
    46,
    TRUE,
    TRUE
  ),
  (
    'a5000000-0000-4000-8000-000000000002',
    'a0000000-0000-4000-8000-000000000001',
    'a4000000-0000-4000-8000-000000000002',
    'Grameenphone Enterprise v2',
    1,
    'https://assets.newspulse.example/sponsors/gp/logo-on-dark.svg',
    'https://assets.newspulse.example/sponsors/gp/logo-on-light.svg',
    'https://assets.newspulse.example/sponsors/gp/logo-mono.svg',
    '#00A3E0',
    '#061A26',
    'POWERED BY',
    'সহযোগিতায়',
    'Connecting Bangladesh forward',
    'এগিয়ে যাক বাংলাদেশ',
    16,
    44,
    TRUE,
    TRUE
  )
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 6. PR Campaigns & Rotating Flights (60% SoV vs 40% SoV + Scheduled Flash Takeover)
-- -----------------------------------------------------------------------------
INSERT INTO public.ad_campaigns (
  id, org_id, advertiser_id, campaign_title, billing_model, contracted_value_bdt,
  target_impressions, status
)
VALUES
  (
    'a6000000-0000-4000-8000-000000000001',
    'a0000000-0000-4000-8000-000000000001',
    'a4000000-0000-4000-8000-000000000001',
    'bKash Digital Economy Q4 Sponsorship',
    'SHARE_OF_VOICE',
    1200000.00,
    2500000,
    'ACTIVE'
  ),
  (
    'a6000000-0000-4000-8000-000000000002',
    'a0000000-0000-4000-8000-000000000001',
    'a4000000-0000-4000-8000-000000000002',
    'Grameenphone Connectivity Insights Q4',
    'SHARE_OF_VOICE',
    850000.00,
    1800000,
    'ACTIVE'
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.ad_flights (
  id, org_id, campaign_id, creative_kit_id, inventory_format,
  target_brand_ids, target_platforms, included_categories, excluded_categories,
  priority_tier, sov_weight, start_at_bst, end_at_bst,
  daily_post_cap, total_post_cap, status
)
VALUES
  -- bKash: 60% SoV active footer ribbon
  (
    'a7000000-0000-4000-8000-000000000001',
    'a0000000-0000-4000-8000-000000000001',
    'a6000000-0000-4000-8000-000000000001',
    'a5000000-0000-4000-8000-000000000001',
    'FOOTER_RIBBON',
    ARRAY['a1000000-0000-4000-8000-000000000001']::UUID[],
    ARRAY['INSTAGRAM', 'FACEBOOK', 'LINKEDIN', 'X', 'TELEGRAM'],
    ARRAY['ALL'],
    ARRAY['Crime', 'Disaster', 'Accident'],
    2,
    60,
    now() - INTERVAL '2 days',
    now() + INTERVAL '30 days',
    8,
    200,
    'ACTIVE'
  ),
  -- Grameenphone: 40% SoV active footer ribbon
  (
    'a7000000-0000-4000-8000-000000000002',
    'a0000000-0000-4000-8000-000000000001',
    'a6000000-0000-4000-8000-000000000002',
    'a5000000-0000-4000-8000-000000000002',
    'FOOTER_RIBBON',
    ARRAY['a1000000-0000-4000-8000-000000000001']::UUID[],
    ARRAY['INSTAGRAM', 'FACEBOOK', 'LINKEDIN', 'X', 'TELEGRAM'],
    ARRAY['ALL'],
    ARRAY['Crime', 'Disaster', 'Accident'],
    2,
    40,
    now() - INTERVAL '2 days',
    now() + INTERVAL '30 days',
    6,
    150,
    'ACTIVE'
  ),
  -- bKash: Scheduled Priority-1 Flash Takeover starting tomorrow BST
  (
    'a7000000-0000-4000-8000-000000000003',
    'a0000000-0000-4000-8000-000000000001',
    'a6000000-0000-4000-8000-000000000001',
    'a5000000-0000-4000-8000-000000000001',
    'FLASH_TAKEOVER',
    ARRAY['a1000000-0000-4000-8000-000000000001']::UUID[],
    ARRAY['INSTAGRAM', 'FACEBOOK'],
    ARRAY['Economy', 'Fintech', 'Technology'],
    ARRAY['Crime', 'Disaster', 'Accident'],
    1,
    100,
    now() + INTERVAL '1 day',
    now() + INTERVAL '3 days',
    4,
    8,
    'SCHEDULED'
  )
ON CONFLICT (id) DO NOTHING;
