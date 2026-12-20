import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATION_PATH = path.resolve(
  import.meta.dirname,
  "../supabase/migrations/0004_rls_security_and_cron.sql",
);
const SEED_PATH = path.resolve(import.meta.dirname, "../supabase/seed.sql");

const ALL_18_TABLES = [
  "organizations",
  "org_members",
  "brands",
  "brand_design_tokens",
  "news_sources",
  "social_accounts",
  "raw_articles",
  "story_clusters",
  "cluster_articles",
  "visual_assets",
  "generated_posts",
  "publish_jobs",
  "post_analytics",
  "pr_advertisers",
  "ad_creative_kits",
  "ad_campaigns",
  "ad_flights",
  "ad_delivery_ledger",
] as const;

describe("Migration 0004 & seed.sql static contract", () => {
  const sql = fs.readFileSync(MIGRATION_PATH, "utf8");
  const seed = fs.readFileSync(SEED_PATH, "utf8");

  it("enables and forces RLS on all 18 application tables", () => {
    for (const table of ALL_18_TABLES) {
      expect(sql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
      expect(sql).toContain(`ALTER TABLE public.${table} FORCE ROW LEVEL SECURITY;`);
    }
  });

  it("defines user_org_ids() and user_has_org_role() safely", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.user_org_ids()");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.user_has_org_role(");
    expect(sql).toContain("SET search_path = public");
    expect(sql).toContain("(SELECT auth.uid())");
    expect(sql).not.toMatch(/auth\.role\(\)/i);
    expect(sql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
  });

  it("creates social_accounts_public view without encrypted ciphertext columns", () => {
    const viewMatch = /CREATE OR REPLACE VIEW public\.social_accounts_public[\s\S]*?;/.exec(sql);
    expect(viewMatch).not.toBeNull();
    const viewDef = viewMatch?.[0] ?? "";
    expect(viewDef).toContain("security_invoker = true");
    expect(viewDef).not.toContain("encrypted_access_token");
    expect(viewDef).not.toContain("token_iv");
    expect(viewDef).not.toContain("token_auth_tag");
  });

  it("guards pg_cron jobs for flight lifecycle and 03:00 BST token rotation", () => {
    expect(sql).toContain("pg_available_extensions WHERE name = 'pg_cron'");
    expect(sql).toContain("'* * * * *'");
    expect(sql).toContain("'0 21 * * *'");
    expect(sql).toContain("INTERVAL '15 days'");
  });

  it("seeds 2 isolated orgs, 8 BD news sources, bKash, Grameenphone, and 60/40 + Flash flights", () => {
    expect(seed).toContain("Dhaka Pulse Media");
    expect(seed).toContain("Rival Test Media");
    expect(seed).toContain("business-pulse-bd");
    expect(seed).toContain('"token_version": "2.4.0"');
    for (const source of [
      "Prothom Alo",
      "The Daily Star",
      "The Business Standard",
      "Bonik Barta",
      "Dhaka Tribune",
      "bdnews24",
      "Somoy News",
      "The Financial Express",
    ]) {
      expect(seed).toContain(source);
    }
    expect(seed).toContain("bKash");
    expect(seed).toContain("Grameenphone");
    expect(seed).toContain("নগদ");
    expect(seed).toContain("বাংলালিংক");
    expect(seed).toContain("FLASH_TAKEOVER");
  });
});
