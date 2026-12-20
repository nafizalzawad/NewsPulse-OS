-- =============================================================================
-- Verification Script: Confirm HNSW Index Scan on public.match_story_cluster
-- Run locally after `supabase start && supabase db reset`:
--   psql "$DATABASE_URL" -f packages/db-schema/supabase/scripts/verify_0002_hnsw_explain.sql
-- =============================================================================

BEGIN;

-- Seed a temporary org and 500 synthetic 768-dim story_clusters (rolled back at end).
WITH seed_org AS (
  INSERT INTO public.organizations (name, slug)
  VALUES ('HNSW Verify Org', 'hnsw-verify-tmp')
  RETURNING id
)
INSERT INTO public.story_clusters (
  org_id,
  canonical_headline,
  category,
  centroid_embedding,
  status
)
SELECT
  seed_org.id,
  'Synthetic Story Cluster #' || g,
  'Economy',
  (SELECT array_agg(random()::real)::vector(768) FROM generate_series(1, 768)),
  'NEW'
FROM seed_org, generate_series(1, 500) AS g;

ANALYZE public.story_clusters;

-- Tune ef_search for recall/latency balance and verify HNSW Index Scan plan.
SET LOCAL enable_seqscan = off;
SET LOCAL hnsw.ef_search = 64;

EXPLAIN (ANALYZE, BUFFERS)
SELECT *
FROM public.match_story_cluster(
  (SELECT id FROM public.organizations WHERE slug = 'hnsw-verify-tmp'),
  (SELECT array_agg(0.5::real)::vector(768) FROM generate_series(1, 768)),
  0.95,
  36
);

ROLLBACK;
