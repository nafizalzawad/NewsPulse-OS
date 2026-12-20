-- =============================================================================
-- NewsPulse OS v2.0 — Migration 0002: News Pipeline, Assets, Publishing & pgvector
-- Target: PostgreSQL 16 + pgvector (Supabase)
-- Embedding Dimension Standard: vector(768)
--   Matches Gemini `text-embedding-004` (native 768-dim) or OpenAI
--   `text-embedding-3-small` / Gemini Matryoshka configured with `dimensions: 768`.
--   Chosen for 50% lower HNSW RAM footprint vs vector(1536) and sub-50ms ANN lookup.
-- Cross-Contract Note:
--   `post_analytics.snapshot_window` uses ('2H', '24H', '48H'); worker adapters
--   map shared-contracts `AnalyticsSnapshotSchema` ('+2h' | '+24h' | '+48h').
-- Rollback notes: Drop RPC match_story_cluster, then drop post_analytics,
--   publish_jobs, generated_posts, visual_assets, cluster_articles,
--   story_clusters, raw_articles in reverse FK dependency order.
-- =============================================================================

-- Ensure parent news_sources supports composite tenant-safe foreign keys.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'news_sources_id_org_unique'
      AND conrelid = 'public.news_sources'::regclass
  ) THEN
    ALTER TABLE public.news_sources
      ADD CONSTRAINT news_sources_id_org_unique UNIQUE (id, org_id);
  END IF;
END;
$$;

-- -----------------------------------------------------------------------------
-- 1. raw_articles (Ingested source items + vector(768) embedding)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.raw_articles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  source_id UUID NOT NULL,
  canonical_url TEXT NOT NULL CHECK (canonical_url ~ '^https?://'),
  url_hash CHAR(64) NOT NULL CHECK (url_hash ~ '^[0-9a-f]{64}$'),
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 2),
  raw_body TEXT NOT NULL DEFAULT '',
  published_at TIMESTAMPTZ,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  language TEXT NOT NULL DEFAULT 'BN'
    CHECK (language IN ('BN', 'EN', 'BILINGUAL')),
  extraction_method TEXT NOT NULL
    CHECK (extraction_method IN ('RSS', 'CHEERIO', 'FIRECRAWL')),
  embedding vector(768),
  CONSTRAINT raw_articles_source_org_fk
    FOREIGN KEY (source_id, org_id)
    REFERENCES public.news_sources(id, org_id)
    ON DELETE RESTRICT,
  CONSTRAINT raw_articles_org_url_hash_unique UNIQUE (org_id, url_hash),
  CONSTRAINT raw_articles_id_org_unique UNIQUE (id, org_id)
);

-- HNSW cosine index for article deduplication & semantic similarity
CREATE INDEX IF NOT EXISTS idx_raw_articles_embedding_hnsw
  ON public.raw_articles
  USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS idx_raw_articles_org_id
  ON public.raw_articles USING btree (org_id);
CREATE INDEX IF NOT EXISTS idx_raw_articles_source_id
  ON public.raw_articles USING btree (source_id);
CREATE INDEX IF NOT EXISTS idx_raw_articles_org_fetched_at
  ON public.raw_articles USING btree (org_id, fetched_at DESC);
CREATE INDEX IF NOT EXISTS idx_raw_articles_published_at
  ON public.raw_articles USING btree (published_at DESC);

-- -----------------------------------------------------------------------------
-- 2. story_clusters (Deduplicated stories with default-closed safety gating)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.story_clusters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  canonical_headline TEXT NOT NULL CHECK (char_length(trim(canonical_headline)) >= 4),
  category TEXT NOT NULL DEFAULT 'General' CHECK (char_length(trim(category)) >= 2),
  centroid_embedding vector(768),
  article_count INT NOT NULL DEFAULT 1 CHECK (article_count >= 1),
  merged_facts_jsonb JSONB NOT NULL DEFAULT '{}'::jsonb,
  extracted_entities TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  extracted_numbers TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  sentiment_label TEXT,
  -- Law #5: Default-closed Tragedy Ad-Blocker enforced at schema constraint level.
  sponsor_safe BOOLEAN NOT NULL DEFAULT FALSE,
  safety_confidence NUMERIC(4, 3)
    CHECK (safety_confidence IS NULL OR (safety_confidence >= 0.000 AND safety_confidence <= 1.000)),
  risk_tier TEXT NOT NULL DEFAULT 'TIER_3_MANDATORY_HITL'
    CHECK (risk_tier IN ('TIER_1_AUTO', 'TIER_2_SOFT_REVIEW', 'TIER_3_MANDATORY_HITL')),
  status TEXT NOT NULL DEFAULT 'NEW'
    CHECK (status IN ('NEW', 'MERGED', 'PROCESSED', 'ARCHIVED')),
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT story_clusters_sponsor_safe_requires_confidence
    CHECK (NOT sponsor_safe OR (safety_confidence IS NOT NULL AND safety_confidence >= 0.900)),
  CONSTRAINT story_clusters_id_org_unique UNIQUE (id, org_id)
);

-- HNSW cosine index for real-time cluster matching (< 50ms)
CREATE INDEX IF NOT EXISTS idx_story_clusters_centroid_hnsw
  ON public.story_clusters
  USING hnsw (centroid_embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS idx_story_clusters_org_id
  ON public.story_clusters USING btree (org_id);
CREATE INDEX IF NOT EXISTS idx_story_clusters_org_status_updated
  ON public.story_clusters USING btree (org_id, status, last_updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_story_clusters_entities_gin
  ON public.story_clusters USING gin (extracted_entities);
CREATE INDEX IF NOT EXISTS idx_story_clusters_merged_facts_gin
  ON public.story_clusters USING gin (merged_facts_jsonb);

-- -----------------------------------------------------------------------------
-- 3. cluster_articles (Tenant-safe join table linking clusters <-> raw articles)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cluster_articles (
  cluster_id UUID NOT NULL,
  article_id UUID NOT NULL,
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  cosine_distance NUMERIC(5, 4) NOT NULL
    CHECK (cosine_distance >= 0.0000 AND cosine_distance <= 2.0000),
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (cluster_id, article_id),
  CONSTRAINT cluster_articles_cluster_org_fk
    FOREIGN KEY (cluster_id, org_id)
    REFERENCES public.story_clusters(id, org_id)
    ON DELETE CASCADE,
  CONSTRAINT cluster_articles_article_org_fk
    FOREIGN KEY (article_id, org_id)
    REFERENCES public.raw_articles(id, org_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_cluster_articles_org_id
  ON public.cluster_articles USING btree (org_id);
CREATE INDEX IF NOT EXISTS idx_cluster_articles_article_id
  ON public.cluster_articles USING btree (article_id);

-- -----------------------------------------------------------------------------
-- 4. visual_assets (4-tier copyright-safe asset library — Law #6)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.visual_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  r2_url TEXT NOT NULL CHECK (r2_url ~ '^https://'),
  license_tier TEXT NOT NULL
    CHECK (
      license_tier IN (
        'OWNED_ORIGINAL',
        'LICENSED_WIRE',
        'PRESS_RELEASE_VERIFIED',
        'CC_VERIFIED'
      )
    ),
  source_attribution TEXT NOT NULL CHECK (char_length(trim(source_attribution)) >= 2),
  tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  focal_x NUMERIC(4, 3) NOT NULL DEFAULT 0.500 CHECK (focal_x >= 0.000 AND focal_x <= 1.000),
  focal_y NUMERIC(4, 3) NOT NULL DEFAULT 0.500 CHECK (focal_y >= 0.000 AND focal_y <= 1.000),
  width INT NOT NULL CHECK (width > 0),
  height INT NOT NULL CHECK (height > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT visual_assets_id_org_unique UNIQUE (id, org_id)
);

CREATE INDEX IF NOT EXISTS idx_visual_assets_org_id
  ON public.visual_assets USING btree (org_id);
CREATE INDEX IF NOT EXISTS idx_visual_assets_tags_gin
  ON public.visual_assets USING gin (tags);
CREATE INDEX IF NOT EXISTS idx_visual_assets_license_tier
  ON public.visual_assets USING btree (org_id, license_tier);

-- -----------------------------------------------------------------------------
-- 5. generated_posts (Synthesized editorial drafts + rendered batch pointers)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.generated_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  cluster_id UUID NOT NULL,
  brand_id UUID NOT NULL,
  token_version TEXT NOT NULL
    CHECK (token_version ~ '^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)$'),
  editorial_payload_jsonb JSONB NOT NULL,
  fact_audit_jsonb JSONB NOT NULL,
  visual_asset_id UUID,
  risk_tier TEXT NOT NULL DEFAULT 'TIER_3_MANDATORY_HITL'
    CHECK (risk_tier IN ('TIER_1_AUTO', 'TIER_2_SOFT_REVIEW', 'TIER_3_MANDATORY_HITL')),
  approval_status TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (
      approval_status IN (
        'PENDING',
        'APPROVED',
        'REJECTED',
        'AUTO_APPROVED',
        'PUBLISHED',
        'FAILED'
      )
    ),
  approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  render_batch_id UUID,
  rendered_assets_jsonb JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT generated_posts_cluster_org_fk
    FOREIGN KEY (cluster_id, org_id)
    REFERENCES public.story_clusters(id, org_id)
    ON DELETE RESTRICT,
  CONSTRAINT generated_posts_brand_org_fk
    FOREIGN KEY (brand_id, org_id)
    REFERENCES public.brands(id, org_id)
    ON DELETE CASCADE,
  -- PostgreSQL 15+ column-scoped ON DELETE SET NULL keeps org_id intact.
  CONSTRAINT generated_posts_visual_asset_org_fk
    FOREIGN KEY (visual_asset_id, org_id)
    REFERENCES public.visual_assets(id, org_id)
    ON DELETE SET NULL (visual_asset_id),
  CONSTRAINT generated_posts_id_org_unique UNIQUE (id, org_id)
);

CREATE INDEX IF NOT EXISTS idx_generated_posts_org_id
  ON public.generated_posts USING btree (org_id);
CREATE INDEX IF NOT EXISTS idx_generated_posts_cluster_id
  ON public.generated_posts USING btree (cluster_id);
CREATE INDEX IF NOT EXISTS idx_generated_posts_brand_id
  ON public.generated_posts USING btree (brand_id);
CREATE INDEX IF NOT EXISTS idx_generated_posts_visual_asset_id
  ON public.generated_posts USING btree (visual_asset_id);
CREATE INDEX IF NOT EXISTS idx_generated_posts_approved_by
  ON public.generated_posts USING btree (approved_by);
CREATE INDEX IF NOT EXISTS idx_generated_posts_org_approval_created
  ON public.generated_posts USING btree (org_id, approval_status, created_at DESC);

DROP TRIGGER IF EXISTS trg_generated_posts_updated_at ON public.generated_posts;
CREATE TRIGGER trg_generated_posts_updated_at
  BEFORE UPDATE ON public.generated_posts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 6. publish_jobs & post_analytics
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.publish_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  generated_post_id UUID NOT NULL,
  brand_id UUID NOT NULL,
  platform TEXT NOT NULL
    CHECK (platform IN ('INSTAGRAM', 'FACEBOOK', 'LINKEDIN', 'X', 'TELEGRAM')),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (char_length(trim(idempotency_key)) >= 12),
  scheduled_for_bst TIMESTAMPTZ NOT NULL,
  published_at TIMESTAMPTZ,
  external_post_id TEXT,
  live_post_url TEXT CHECK (live_post_url IS NULL OR live_post_url ~ '^https?://'),
  status TEXT NOT NULL DEFAULT 'QUEUED'
    CHECK (status IN ('QUEUED', 'PUBLISHING', 'PUBLISHED', 'FAILED', 'PAUSED')),
  retry_count INT NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT publish_jobs_post_org_fk
    FOREIGN KEY (generated_post_id, org_id)
    REFERENCES public.generated_posts(id, org_id)
    ON DELETE CASCADE,
  CONSTRAINT publish_jobs_brand_org_fk
    FOREIGN KEY (brand_id, org_id)
    REFERENCES public.brands(id, org_id)
    ON DELETE CASCADE,
  CONSTRAINT publish_jobs_id_org_unique UNIQUE (id, org_id)
);

CREATE INDEX IF NOT EXISTS idx_publish_jobs_org_id
  ON public.publish_jobs USING btree (org_id);
CREATE INDEX IF NOT EXISTS idx_publish_jobs_generated_post_id
  ON public.publish_jobs USING btree (generated_post_id);
CREATE INDEX IF NOT EXISTS idx_publish_jobs_brand_id
  ON public.publish_jobs USING btree (brand_id);
CREATE INDEX IF NOT EXISTS idx_publish_jobs_pending_schedule
  ON public.publish_jobs USING btree (status, scheduled_for_bst)
  WHERE status IN ('QUEUED', 'FAILED');

DROP TRIGGER IF EXISTS trg_publish_jobs_updated_at ON public.publish_jobs;
CREATE TRIGGER trg_publish_jobs_updated_at
  BEFORE UPDATE ON public.publish_jobs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.post_analytics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  publish_job_id UUID NOT NULL,
  snapshot_window TEXT NOT NULL CHECK (snapshot_window IN ('2H', '24H', '48H')),
  reach INT NOT NULL DEFAULT 0 CHECK (reach >= 0),
  impressions INT NOT NULL DEFAULT 0 CHECK (impressions >= 0),
  likes INT NOT NULL DEFAULT 0 CHECK (likes >= 0),
  comments INT NOT NULL DEFAULT 0 CHECK (comments >= 0),
  shares INT NOT NULL DEFAULT 0 CHECK (shares >= 0),
  saves INT NOT NULL DEFAULT 0 CHECK (saves >= 0),
  engagement_rate NUMERIC(6, 4) NOT NULL DEFAULT 0.0000 CHECK (engagement_rate >= 0.0000),
  captured_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT post_analytics_job_org_fk
    FOREIGN KEY (publish_job_id, org_id)
    REFERENCES public.publish_jobs(id, org_id)
    ON DELETE CASCADE,
  CONSTRAINT post_analytics_job_window_unique UNIQUE (publish_job_id, snapshot_window)
);

CREATE INDEX IF NOT EXISTS idx_post_analytics_org_id
  ON public.post_analytics USING btree (org_id);
CREATE INDEX IF NOT EXISTS idx_post_analytics_publish_job_id
  ON public.post_analytics USING btree (publish_job_id);
CREATE INDEX IF NOT EXISTS idx_post_analytics_captured_at
  ON public.post_analytics USING btree (org_id, captured_at DESC);

-- -----------------------------------------------------------------------------
-- 7. HNSW Semantic Cluster Matching RPC (SECURITY INVOKER — preserves RLS)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.match_story_cluster(
  p_org_id UUID,
  p_embedding vector(768),
  p_max_distance FLOAT DEFAULT 0.15,
  p_lookback_hours INT DEFAULT 36
)
RETURNS TABLE (
  cluster_id UUID,
  canonical_headline TEXT,
  category TEXT,
  article_count INT,
  status TEXT,
  cosine_distance FLOAT,
  last_updated_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public, extensions
AS $$
  WITH ann_candidates AS (
    -- Ordering by <=> ASC with LIMIT enables Postgres to select the HNSW index.
    SELECT
      sc.id,
      sc.canonical_headline,
      sc.category,
      sc.article_count,
      sc.status,
      (sc.centroid_embedding <=> p_embedding)::FLOAT AS distance,
      sc.last_updated_at,
      sc.org_id
    FROM public.story_clusters AS sc
    WHERE sc.centroid_embedding IS NOT NULL
    ORDER BY sc.centroid_embedding <=> p_embedding ASC
    LIMIT 20
  )
  SELECT
    c.id AS cluster_id,
    c.canonical_headline,
    c.category,
    c.article_count,
    c.status,
    c.distance AS cosine_distance,
    c.last_updated_at
  FROM ann_candidates AS c
  WHERE c.org_id = p_org_id
    AND c.status IN ('NEW', 'MERGED')
    AND c.last_updated_at >= (now() - make_interval(hours => p_lookback_hours))
    AND c.distance <= p_max_distance
  ORDER BY c.distance ASC
  LIMIT 1;
$$;

REVOKE EXECUTE ON FUNCTION public.match_story_cluster(UUID, vector(768), FLOAT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.match_story_cluster(UUID, vector(768), FLOAT, INT) TO authenticated;

-- -----------------------------------------------------------------------------
-- 8. Row Level Security (MANDATORY on every table — cached SELECT helper calls)
-- -----------------------------------------------------------------------------
ALTER TABLE public.raw_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.story_clusters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cluster_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visual_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.generated_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.publish_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_analytics ENABLE ROW LEVEL SECURITY;

-- raw_articles
CREATE POLICY raw_articles_select_member
  ON public.raw_articles FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(org_id)));
CREATE POLICY raw_articles_insert_editors
  ON public.raw_articles FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])));

-- story_clusters
CREATE POLICY story_clusters_select_member
  ON public.story_clusters FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(org_id)));
CREATE POLICY story_clusters_insert_editors
  ON public.story_clusters FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])));
CREATE POLICY story_clusters_update_editors
  ON public.story_clusters FOR UPDATE TO authenticated
  USING ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])))
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])));

-- cluster_articles
CREATE POLICY cluster_articles_select_member
  ON public.cluster_articles FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(org_id)));
CREATE POLICY cluster_articles_insert_editors
  ON public.cluster_articles FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])));

-- visual_assets
CREATE POLICY visual_assets_select_member
  ON public.visual_assets FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(org_id)));
CREATE POLICY visual_assets_insert_editors
  ON public.visual_assets FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])));
CREATE POLICY visual_assets_update_editors
  ON public.visual_assets FOR UPDATE TO authenticated
  USING ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])))
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])));
CREATE POLICY visual_assets_delete_admin
  ON public.visual_assets FOR DELETE TO authenticated
  USING ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN']::public.org_member_role[])));

-- generated_posts
CREATE POLICY generated_posts_select_member
  ON public.generated_posts FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(org_id)));
CREATE POLICY generated_posts_insert_editors
  ON public.generated_posts FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])));
CREATE POLICY generated_posts_update_editors
  ON public.generated_posts FOR UPDATE TO authenticated
  USING ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])))
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])));

-- publish_jobs
CREATE POLICY publish_jobs_select_member
  ON public.publish_jobs FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(org_id)));
CREATE POLICY publish_jobs_insert_editors
  ON public.publish_jobs FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])));
CREATE POLICY publish_jobs_update_editors
  ON public.publish_jobs FOR UPDATE TO authenticated
  USING ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])))
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN', 'EDITOR']::public.org_member_role[])));

-- post_analytics (read for org members; inserts/updates restricted to admin/service_role)
CREATE POLICY post_analytics_select_member
  ON public.post_analytics FOR SELECT TO authenticated
  USING ((SELECT private.is_org_member(org_id)));
CREATE POLICY post_analytics_insert_admin
  ON public.post_analytics FOR INSERT TO authenticated
  WITH CHECK ((SELECT private.has_org_role(org_id, ARRAY['OWNER', 'ADMIN']::public.org_member_role[])));
