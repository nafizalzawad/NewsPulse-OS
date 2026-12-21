-- =============================================================================
-- NewsPulse OS v2.0 — Migration 0007: Solo Beta Telemetry Scorecard View
-- Note: Sequenced as `0007` (after existing 0005_social_accounts_needs_reauth
--   and 0006_post_analytics_status) to preserve strictly monotonic migrations.
-- Security: `security_invoker = true` guarantees org_id RLS is enforced on
--   every underlying table when queried by authenticated operators.
-- Timezone: Daily buckets anchored strictly in `Asia/Dhaka` (BST, UTC+6).
-- Rollback notes: DROP VIEW IF EXISTS public.v_beta_daily_scorecard;
-- =============================================================================

CREATE OR REPLACE VIEW public.v_beta_daily_scorecard
WITH (security_invoker = true) AS
WITH daily_articles AS (
  SELECT
    org_id,
    (fetched_at AT TIME ZONE 'Asia/Dhaka')::DATE AS bst_date,
    COUNT(*)::INT AS raw_articles_ingested
  FROM public.raw_articles
  GROUP BY org_id, (fetched_at AT TIME ZONE 'Asia/Dhaka')::DATE
),
daily_clusters AS (
  SELECT
    org_id,
    (first_seen_at AT TIME ZONE 'Asia/Dhaka')::DATE AS bst_date,
    COUNT(*)::INT AS total_clusters_ingested,
    COALESCE(SUM(GREATEST(article_count - 1, 0)), 0)::INT AS deduplicated_articles
  FROM public.story_clusters
  GROUP BY org_id, (first_seen_at AT TIME ZONE 'Asia/Dhaka')::DATE
),
daily_posts AS (
  SELECT
    p.org_id,
    (p.created_at AT TIME ZONE 'Asia/Dhaka')::DATE AS bst_date,
    COUNT(*)::INT AS total_posts_generated,
    ROUND(
      100.0 * COUNT(*) FILTER (
        WHERE COALESCE((p.fact_audit_jsonb ->> 'passed')::BOOLEAN, FALSE) = TRUE
          AND COALESCE((p.fact_audit_jsonb ->> 'repair_attempted')::BOOLEAN, FALSE) = FALSE
      ) / NULLIF(COUNT(*), 0),
      2
    ) AS fact_audit_first_pass_accuracy_pct,
    ROUND(
      AVG(
        EXTRACT(EPOCH FROM (p.created_at - c.first_seen_at))
      )::NUMERIC,
      2
    ) AS avg_source_to_card_latency_sec,
    ROUND(
      AVG(
        NULLIF((p.rendered_assets_jsonb -> 'telemetry' ->> 'avg_render_ms')::NUMERIC, 0)
      )::NUMERIC,
      2
    ) AS avg_render_time_ms,
    COUNT(*) FILTER (
      WHERE COALESCE((p.rendered_assets_jsonb -> 'telemetry' ->> 'overflow_failed')::BOOLEAN, FALSE) = TRUE
    )::INT AS typography_overflow_count,
    ROUND(
      COALESCE(SUM((p.fact_audit_jsonb ->> 'total_cost_usd')::NUMERIC), 0.00),
      4
    ) AS daily_ai_firecrawl_cost_usd
  FROM public.generated_posts p
  JOIN public.story_clusters c
    ON c.id = p.cluster_id AND c.org_id = p.org_id
  GROUP BY p.org_id, (p.created_at AT TIME ZONE 'Asia/Dhaka')::DATE
),
daily_ad_integrity AS (
  SELECT
    l.org_id,
    (l.created_at AT TIME ZONE 'Asia/Dhaka')::DATE AS bst_date,
    COUNT(*)::INT AS sponsored_deliveries,
    -- Tragedy Ad Leaks MUST ALWAYS be 0.
    COUNT(*) FILTER (
      WHERE c.sponsor_safe = FALSE
    )::INT AS tragedy_ad_leaks,
    -- Competitor Collision Leaks MUST ALWAYS be 0.
    COUNT(*) FILTER (
      WHERE EXISTS (
        SELECT 1
        FROM unnest(COALESCE(adv.competitor_block_keywords, ARRAY[]::TEXT[]) || COALESCE(adv.competitor_block_keywords_bn, ARRAY[]::TEXT[])) AS kw
        WHERE char_length(trim(kw)) > 0
          AND lower(c.canonical_headline) LIKE '%' || lower(trim(kw)) || '%'
      )
    )::INT AS competitor_collision_leaks
  FROM public.ad_delivery_ledger l
  JOIN public.generated_posts p
    ON p.id = l.generated_post_id AND p.org_id = l.org_id
  JOIN public.story_clusters c
    ON c.id = p.cluster_id AND c.org_id = p.org_id
  JOIN public.ad_flights f
    ON f.id = l.flight_id AND f.org_id = l.org_id
  JOIN public.ad_campaigns camp
    ON camp.id = f.campaign_id AND camp.org_id = l.org_id
  JOIN public.pr_advertisers adv
    ON adv.id = camp.advertiser_id AND adv.org_id = l.org_id
  GROUP BY l.org_id, (l.created_at AT TIME ZONE 'Asia/Dhaka')::DATE
),
daily_sov_counts AS (
  SELECT
    l.org_id,
    (l.created_at AT TIME ZONE 'Asia/Dhaka')::DATE AS bst_date,
    f.id AS flight_id,
    f.sov_weight,
    COUNT(*)::NUMERIC AS flight_deliveries
  FROM public.ad_delivery_ledger l
  JOIN public.ad_flights f
    ON f.id = l.flight_id AND f.org_id = l.org_id
  WHERE f.priority_tier = 2
  GROUP BY l.org_id, (l.created_at AT TIME ZONE 'Asia/Dhaka')::DATE, f.id, f.sov_weight
),
daily_sov_variance AS (
  SELECT
    org_id,
    bst_date,
    ABS(
      (100.0 * flight_deliveries / NULLIF(SUM(flight_deliveries) OVER (PARTITION BY org_id, bst_date), 0))
      - (100.0 * sov_weight / NULLIF(SUM(sov_weight) OVER (PARTITION BY org_id, bst_date), 0))
    ) AS flight_variance_pct
  FROM daily_sov_counts
),
daily_sov_agg AS (
  SELECT
    org_id,
    bst_date,
    ROUND(COALESCE(MAX(flight_variance_pct), 0.00)::NUMERIC, 2) AS sov_delivery_variance_pct
  FROM daily_sov_variance
  GROUP BY org_id, bst_date
),
all_days AS (
  SELECT org_id, bst_date FROM daily_articles
  UNION
  SELECT org_id, bst_date FROM daily_clusters
  UNION
  SELECT org_id, bst_date FROM daily_posts
  UNION
  SELECT org_id, bst_date FROM daily_ad_integrity
)
SELECT
  d.org_id,
  d.bst_date,
  COALESCE(c.total_clusters_ingested, 0) AS total_clusters_ingested,
  COALESCE(a.raw_articles_ingested, 0) AS raw_articles_ingested,
  ROUND(
    COALESCE(
      100.0 * c.deduplicated_articles / NULLIF(a.raw_articles_ingested, 0),
      0.00
    )::NUMERIC,
    2
  ) AS duplicate_dedup_ratio_pct,
  COALESCE(p.fact_audit_first_pass_accuracy_pct, 100.00) AS fact_audit_first_pass_accuracy_pct,
  COALESCE(p.avg_source_to_card_latency_sec, 0.00) AS avg_source_to_card_latency_sec,
  COALESCE(p.avg_render_time_ms, 0.00) AS avg_render_time_ms,
  COALESCE(p.typography_overflow_count, 0) AS typography_overflow_count,
  COALESCE(ad.tragedy_ad_leaks, 0) AS tragedy_ad_leaks,
  COALESCE(ad.competitor_collision_leaks, 0) AS competitor_collision_leaks,
  COALESCE(s.sov_delivery_variance_pct, 0.00) AS sov_delivery_variance_pct,
  COALESCE(p.daily_ai_firecrawl_cost_usd, 0.0000) AS daily_ai_firecrawl_cost_usd,
  COALESCE(ad.sponsored_deliveries, 0) AS sponsored_deliveries,
  COALESCE(p.total_posts_generated, 0) AS total_posts_generated
FROM all_days d
LEFT JOIN daily_articles a ON a.org_id = d.org_id AND a.bst_date = d.bst_date
LEFT JOIN daily_clusters c ON c.org_id = d.org_id AND c.bst_date = d.bst_date
LEFT JOIN daily_posts p ON p.org_id = d.org_id AND p.bst_date = d.bst_date
LEFT JOIN daily_ad_integrity ad ON ad.org_id = d.org_id AND ad.bst_date = d.bst_date
LEFT JOIN daily_sov_agg s ON s.org_id = d.org_id AND s.bst_date = d.bst_date;

REVOKE ALL ON public.v_beta_daily_scorecard FROM PUBLIC;
GRANT SELECT ON public.v_beta_daily_scorecard TO authenticated;
