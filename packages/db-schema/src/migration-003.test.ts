import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATION_PATH = path.resolve(
  import.meta.dirname,
  "../supabase/migrations/0003_dynamic_pr_adops.sql",
);
const VERIFY_SCRIPT_PATH = path.resolve(
  import.meta.dirname,
  "../supabase/scripts/verify_0003_adops.sql",
);

describe("Migration 0003 static contract", () => {
  const sql = fs.readFileSync(MIGRATION_PATH, "utf8");
  const verifySql = fs.readFileSync(VERIFY_SCRIPT_PATH, "utf8");

  it("creates all 5 Enterprise PR Ad-Ops tables and enables RLS on each", () => {
    const tables = [
      "pr_advertisers",
      "ad_creative_kits",
      "ad_campaigns",
      "ad_flights",
      "ad_delivery_ledger",
    ];
    for (const table of tables) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS public.${table}`);
      expect(sql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
    }
  });

  it("enforces exact CHECK enums for verticals, billing, inventory formats, and priority tiers", () => {
    for (const v of [
      "FINTECH",
      "TELCO",
      "FMCG",
      "BANKING",
      "ECOMMERCE",
      "REAL_ESTATE",
      "AUTO",
      "EDTECH",
      "OTHER",
    ]) {
      expect(sql).toContain(`'${v}'`);
    }
    for (const b of ["FIXED_FLIGHT", "PER_POST", "SHARE_OF_VOICE", "CPM_GUARANTEED"]) {
      expect(sql).toContain(`'${b}'`);
    }
    for (const f of [
      "FOOTER_RIBBON",
      "HEADER_PILL",
      "DESK_TAKEOVER",
      "CAROUSEL_OUTRO",
      "FLASH_TAKEOVER",
    ]) {
      expect(sql).toContain(`'${f}'`);
    }
    expect(sql).toContain("CHECK (priority_tier IN (1, 2, 3))");
    expect(sql).toContain("CHECK (sov_weight BETWEEN 1 AND 100)");
    expect(sql).toContain("CHECK (clearspace_px >= 8)");
    expect(sql).toContain("CHECK (max_logo_height_px BETWEEN 20 AND 72)");
    expect(sql).toContain("CONSTRAINT ad_flights_window_valid CHECK (end_at_bst > start_at_bst)");
  });

  it("creates GIN indexes and composite partial ACTIVE flight index", () => {
    expect(sql).toMatch(/USING gin \(target_brand_ids\)/);
    expect(sql).toMatch(/USING gin \(target_platforms\)/);
    expect(sql).toMatch(/USING gin \(included_categories\)/);
    expect(sql).toMatch(
      /idx_ad_flights_active_eligibility[\s\S]*\(org_id, status, priority_tier, start_at_bst, end_at_bst\)[\s\S]*WHERE status = 'ACTIVE'/,
    );
  });

  it("protects ad_delivery_ledger with BEFORE DELETE and BEFORE UPDATE immutability triggers", () => {
    expect(sql).toContain("BEFORE DELETE ON public.ad_delivery_ledger");
    expect(sql).toContain("BEFORE UPDATE ON public.ad_delivery_ledger");
    expect(sql).toContain("NEW.verified_hash IS DISTINCT FROM OLD.verified_hash");
    expect(sql).toContain("NEW.rendered_asset_r2_url IS DISTINCT FROM OLD.rendered_asset_r2_url");
    expect(sql).not.toMatch(/CREATE POLICY\s+ad_delivery_ledger_delete/i);
  });

  it("defines atomic FOR UPDATE reserve_ad_flight_slot RPC with Asia/Dhaka day boundary", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.reserve_ad_flight_slot(");
    expect(sql).toContain("FOR UPDATE;");
    expect(sql).toContain("AT TIME ZONE 'Asia/Dhaka'");
    expect(sql).toContain("EXHAUSTED");
    expect(sql).toContain("SECURITY INVOKER");
    expect(sql).not.toMatch(/auth\.role\(\)/i);
    expect(sql).not.toMatch(/USING\s*\(\s*true\s*\)/i);
  });

  it("includes transactional live verification script", () => {
    expect(verifySql).toContain("reserve_ad_flight_slot");
    expect(verifySql).toContain("DAILY_CAP_REACHED");
    expect(verifySql).toContain("ROLLBACK;");
  });
});
