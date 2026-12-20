import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATION_PATH = path.resolve(
  import.meta.dirname,
  "../supabase/migrations/0002_news_pipeline_pgvector.sql",
);
const EXPLAIN_SCRIPT_PATH = path.resolve(
  import.meta.dirname,
  "../supabase/scripts/verify_0002_hnsw_explain.sql",
);

describe("Migration 0002 static contract", () => {
  const sql = fs.readFileSync(MIGRATION_PATH, "utf8");
  const explainSql = fs.readFileSync(EXPLAIN_SCRIPT_PATH, "utf8");

  it("creates all 7 pipeline tables and enables RLS on each", () => {
    const tables = [
      "raw_articles",
      "story_clusters",
      "cluster_articles",
      "visual_assets",
      "generated_posts",
      "publish_jobs",
      "post_analytics",
    ];
    for (const table of tables) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS public.${table}`);
      expect(sql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
    }
  });

  it("standardizes on vector(768) with HNSW vector_cosine_ops (m = 16, ef_construction = 64)", () => {
    expect(sql).toContain("embedding vector(768)");
    expect(sql).toContain("centroid_embedding vector(768)");
    expect(sql).toMatch(
      /idx_raw_articles_embedding_hnsw[\s\S]*USING hnsw \(embedding vector_cosine_ops\)[\s\S]*WITH \(m = 16, ef_construction = 64\)/,
    );
    expect(sql).toMatch(
      /idx_story_clusters_centroid_hnsw[\s\S]*USING hnsw \(centroid_embedding vector_cosine_ops\)[\s\S]*WITH \(m = 16, ef_construction = 64\)/,
    );
  });

  it("enforces default-closed sponsor_safe constraint and unique keys", () => {
    expect(sql).toContain("sponsor_safe BOOLEAN NOT NULL DEFAULT FALSE");
    expect(sql).toContain(
      "CHECK (NOT sponsor_safe OR (safety_confidence IS NOT NULL AND safety_confidence >= 0.900))",
    );
    expect(sql).toContain("CONSTRAINT raw_articles_org_url_hash_unique UNIQUE (org_id, url_hash)");
    expect(sql).toContain("idempotency_key TEXT NOT NULL UNIQUE");
    expect(sql).toContain(
      "CONSTRAINT post_analytics_job_window_unique UNIQUE (publish_job_id, snapshot_window)",
    );
  });

  it("enforces 4-tier copyright-safe license tiers on visual_assets", () => {
    for (const tier of [
      "OWNED_ORIGINAL",
      "LICENSED_WIRE",
      "PRESS_RELEASE_VERIFIED",
      "CC_VERIFIED",
    ]) {
      expect(sql).toContain(`'${tier}'`);
    }
  });

  it("defines match_story_cluster RPC as SECURITY INVOKER preserving RLS", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.match_story_cluster(");
    expect(sql).toContain("p_embedding vector(768)");
    expect(sql).toContain("p_max_distance FLOAT DEFAULT 0.15");
    expect(sql).toContain("p_lookback_hours INT DEFAULT 36");
    expect(sql).toContain("SECURITY INVOKER");
    expect(sql).toContain("ORDER BY sc.centroid_embedding <=> p_embedding ASC");
    expect(sql).not.toMatch(/auth\.role\(\)/i);
    expect(sql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
  });

  it("includes transactional EXPLAIN ANALYZE verification script", () => {
    expect(explainSql).toContain("EXPLAIN (ANALYZE, BUFFERS)");
    expect(explainSql).toContain("public.match_story_cluster(");
    expect(explainSql).toContain("ROLLBACK;");
  });
});
