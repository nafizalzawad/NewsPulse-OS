import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATION_PATH = path.resolve(
  import.meta.dirname,
  "../supabase/migrations/0001_core_multitenant_foundation.sql",
);
const CONFIG_PATH = path.resolve(import.meta.dirname, "../supabase/config.toml");

describe("Migration 0001 static contract", () => {
  const sql = fs.readFileSync(MIGRATION_PATH, "utf8");
  const config = fs.readFileSync(CONFIG_PATH, "utf8");

  it("configures PostgreSQL 17 in supabase/config.toml (required by Supabase CLI v3)", () => {
    expect(config).toMatch(/major_version\s*=\s*17/);
  });

  it("enables all 4 required extensions", () => {
    for (const ext of ["pgcrypto", "uuid-ossp", "vector", "pg_trgm"]) {
      expect(sql).toContain(`CREATE EXTENSION IF NOT EXISTS "${ext}"`);
    }
  });

  it("creates all 6 core tenant tables and enables RLS on each", () => {
    const tables = [
      "organizations",
      "org_members",
      "brands",
      "brand_design_tokens",
      "news_sources",
      "social_accounts",
    ];
    for (const table of tables) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS public.${table}`);
      expect(sql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
    }
  });

  it("enforces partial unique active token index per brand", () => {
    expect(sql).toMatch(
      /CREATE UNIQUE INDEX IF NOT EXISTS uidx_brand_design_tokens_one_active_per_brand[\s\S]*ON public\.brand_design_tokens \(brand_id\)[\s\S]*WHERE is_active = TRUE;/,
    );
  });

  it("avoids deprecated auth.role() and USING (true) in RLS policies", () => {
    expect(sql).not.toMatch(/auth\.role\(\)/i);
    expect(sql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
  });

  it("keeps SECURITY DEFINER helpers in non-exposed private schema with search_path locked", () => {
    expect(sql).toContain("CREATE SCHEMA IF NOT EXISTS private;");
    expect(sql).toContain("REVOKE ALL ON SCHEMA private FROM PUBLIC;");
    expect(sql).toContain("SET search_path = ''");
    expect(sql).toContain("(SELECT auth.uid())");
  });
});
