/**
 * NewsPulse OS v2.0 — Idempotent 14-Day Solo Beta Seeder
 * Zero external runtime dependencies (uses native Node.js 22+ `fetch` against PostgREST).
 *
 * Usage:
 *   node scripts/seed-solo-beta.ts --dry-run
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/seed-solo-beta.ts
 *
 * Seeds the exact conservative Solo Beta Day 1 profile:
 * - 1 Flagship Bilingual Brand (`business-pulse-bd`, auto_publish_tier1_enabled = FALSE)
 * - Active Day 1 Platforms ONLY: FACEBOOK, INSTAGRAM, TELEGRAM (LinkedIn/X/Remotion OFF)
 * - 35-minute minimum publish interval, $5.00/day total AI/Firecrawl spend cap
 * - 8 live Bangladeshi RSS/web news sources
 * - 2 mock PR sponsors (bKash 60% SoV + City Bank 40% SoV) with bilingual competitor
 *   blocklists + 1 scheduled 24-hour Priority-1 Flash Takeover
 */

export const SOLO_BETA_PROFILE = {
  org: {
    id: "a0000000-0000-4000-8000-000000000001",
    name: "Dhaka Pulse Media (Solo Beta)",
    slug: "dhaka-pulse-media",
    plan_tier: "PRO",
    daily_ai_budget_usd: 5.0,
  },
  brand: {
    id: "a1000000-0000-4000-8000-000000000001",
    org_id: "a0000000-0000-4000-8000-000000000001",
    name: "Business Pulse BD (Beta)",
    slug: "business-pulse-bd",
    language_mode: "BILINGUAL",
    editorial_persona_prompt:
      "Authoritative, concise Bangladesh business, macroeconomy, and technology newsroom voice. Strictly factual attribution only.",
    // Day 1 Beta Platforms ONLY (LinkedIn, X, and Remotion remain OFF until Day 15).
    active_platforms: ["FACEBOOK", "INSTAGRAM", "TELEGRAM"],
    auto_publish_tier1_enabled: false,
    min_post_interval_minutes: 35,
    status: "ACTIVE",
  },
  newsSources: [
    {
      id: "b1000000-0000-4000-8000-000000000001",
      name: "Prothom Alo",
      domain: "prothomalo.com",
      rss_url: "https://www.prothomalo.com/feed",
      language: "BN",
      credibility_weight: 0.95,
    },
    {
      id: "b1000000-0000-4000-8000-000000000002",
      name: "The Daily Star",
      domain: "thedailystar.net",
      rss_url: "https://www.thedailystar.net/frontpage/rss.xml",
      language: "EN",
      credibility_weight: 0.95,
    },
    {
      id: "b1000000-0000-4000-8000-000000000003",
      name: "The Business Standard",
      domain: "tbsnews.net",
      rss_url: "https://www.tbsnews.net/rss.xml",
      language: "EN",
      credibility_weight: 0.92,
    },
    {
      id: "b1000000-0000-4000-8000-000000000004",
      name: "Bonik Barta",
      domain: "bonikbarta.net",
      rss_url: "https://bonikbarta.net/feed",
      language: "BN",
      credibility_weight: 0.9,
    },
    {
      id: "b1000000-0000-4000-8000-000000000005",
      name: "Dhaka Tribune",
      domain: "dhakatribune.com",
      rss_url: "https://www.dhakatribune.com/feed",
      language: "EN",
      credibility_weight: 0.88,
    },
    {
      id: "b1000000-0000-4000-8000-000000000006",
      name: "bdnews24",
      domain: "bdnews24.com",
      rss_url: "https://bdnews24.com/rss.xml",
      language: "BILINGUAL",
      credibility_weight: 0.88,
    },
    {
      id: "b1000000-0000-4000-8000-000000000007",
      name: "Financial Express BD",
      domain: "thefinancialexpress.com.bd",
      rss_url: "https://thefinancialexpress.com.bd/feed",
      language: "EN",
      credibility_weight: 0.9,
    },
    {
      id: "b1000000-0000-4000-8000-000000000008",
      name: "Somoy News",
      domain: "somoynews.tv",
      rss_url: "https://www.somoynews.tv/feed",
      language: "BN",
      credibility_weight: 0.82,
    },
  ],
  advertisers: [
    {
      id: "a4000000-0000-4000-8000-000000000001",
      client_name: "bKash (Beta Mock)",
      industry_vertical: "FINTECH",
      competitor_block_keywords: ["Nagad", "Rocket", "Upay"],
      competitor_block_keywords_bn: ["নগদ", "রকেট", "উপায়"],
    },
    {
      id: "a4000000-0000-4000-8000-000000000003",
      client_name: "City Bank (Beta Mock)",
      industry_vertical: "BANKING",
      competitor_block_keywords: ["BRAC Bank", "Dutch-Bangla", "EBL"],
      competitor_block_keywords_bn: ["ব্র্যাক ব্যাংক", "ডাচ-বাংলা", "ইবিএল"],
    },
  ],
} as const;

async function main(): Promise<void> {
  const isDryRun = process.argv.includes("--dry-run");
  const orgId = SOLO_BETA_PROFILE.org.id;
  const brandId = SOLO_BETA_PROFILE.brand.id;
  const now = Date.now();
  const in14DaysIso = new Date(now + 14 * 24 * 60 * 60 * 1000).toISOString();
  const flashStartIso = new Date(now + 24 * 60 * 60 * 1000).toISOString();
  const flashEndIso = new Date(now + 48 * 60 * 60 * 1000).toISOString();

  if (isDryRun) {
    console.warn(
      JSON.stringify(
        {
          mode: "DRY_RUN",
          org: SOLO_BETA_PROFILE.org.slug,
          brand: SOLO_BETA_PROFILE.brand.slug,
          auto_publish_tier1_enabled: SOLO_BETA_PROFILE.brand.auto_publish_tier1_enabled,
          active_platforms: SOLO_BETA_PROFILE.brand.active_platforms,
          min_post_interval_minutes: SOLO_BETA_PROFILE.brand.min_post_interval_minutes,
          daily_ai_budget_usd: SOLO_BETA_PROFILE.org.daily_ai_budget_usd,
          sources_count: SOLO_BETA_PROFILE.newsSources.length,
          mock_sponsors: SOLO_BETA_PROFILE.advertisers.map((a) => a.client_name),
          flights: [
            { sponsor: "bKash (Beta Mock)", tier: 2, sov_weight: 60 },
            { sponsor: "City Bank (Beta Mock)", tier: 2, sov_weight: 40 },
            { sponsor: "bKash (Beta Mock)", tier: 1, format: "FLASH_TAKEOVER", hours: 24 },
          ],
        },
        null,
        2,
      ),
    );
    return;
  }

  const supabaseUrl = process.env["SUPABASE_URL"] ?? "";
  const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "";
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required (or pass --dry-run).");
  }

  const baseUrl = supabaseUrl.replace(/\/+$/, "");
  const upsertRows = async (table: string, rows: unknown): Promise<void> => {
    const res = await fetch(`${baseUrl}/rest/v1/${table}?on_conflict=id`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(Array.isArray(rows) ? rows : [rows]),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(`Upsert failed for ${table} (${res.status}): ${errBody}`);
    }
  };

  await upsertRows("organizations", SOLO_BETA_PROFILE.org);
  await upsertRows("brands", SOLO_BETA_PROFILE.brand);
  await upsertRows(
    "news_sources",
    SOLO_BETA_PROFILE.newsSources.map((src) => ({
      ...src,
      org_id: orgId,
      is_active: true,
      consecutive_failures: 0,
    })),
  );
  await upsertRows(
    "pr_advertisers",
    SOLO_BETA_PROFILE.advertisers.map((adv) => ({
      ...adv,
      org_id: orgId,
      active_status: true,
    })),
  );

  const kits = [
    {
      id: "a5000000-0000-4000-8000-000000000001",
      org_id: orgId,
      advertiser_id: "a4000000-0000-4000-8000-000000000001",
      kit_name: "bKash Beta Lockup",
      version: 1,
      logo_on_dark_svg_url: "https://beta-assets.newspulse.example/sponsors/bkash-dark.svg",
      logo_on_light_svg_url: "https://beta-assets.newspulse.example/sponsors/bkash-light.svg",
      logo_mono_svg_url: "https://beta-assets.newspulse.example/sponsors/bkash-mono.svg",
      brand_accent_hex: "#E2136E",
      surface_tint_hex: "#1F0814",
      lockup_label_en: "PRESENTED BY",
      lockup_label_bn: "পরিবেশনায়",
      clearspace_px: 16,
      max_logo_height_px: 46,
      wcag_verified: true,
      active: true,
    },
    {
      id: "a5000000-0000-4000-8000-000000000003",
      org_id: orgId,
      advertiser_id: "a4000000-0000-4000-8000-000000000003",
      kit_name: "City Bank Beta Lockup",
      version: 1,
      logo_on_dark_svg_url: "https://beta-assets.newspulse.example/sponsors/city-dark.svg",
      logo_on_light_svg_url: "https://beta-assets.newspulse.example/sponsors/city-light.svg",
      logo_mono_svg_url: "https://beta-assets.newspulse.example/sponsors/city-mono.svg",
      brand_accent_hex: "#D71920",
      surface_tint_hex: "#1F0C0D",
      lockup_label_en: "POWERED BY",
      lockup_label_bn: "সহযোগিতায়",
      clearspace_px: 16,
      max_logo_height_px: 44,
      wcag_verified: true,
      active: true,
    },
  ];
  await upsertRows("ad_creative_kits", kits);

  const campaigns = [
    {
      id: "a6000000-0000-4000-8000-000000000001",
      org_id: orgId,
      advertiser_id: "a4000000-0000-4000-8000-000000000001",
      campaign_title: "bKash Beta 60% SoV",
      billing_model: "SHARE_OF_VOICE",
      contracted_value_bdt: 100000,
      status: "ACTIVE",
    },
    {
      id: "a6000000-0000-4000-8000-000000000003",
      org_id: orgId,
      advertiser_id: "a4000000-0000-4000-8000-000000000003",
      campaign_title: "City Bank Beta 40% SoV",
      billing_model: "SHARE_OF_VOICE",
      contracted_value_bdt: 70000,
      status: "ACTIVE",
    },
  ];
  await upsertRows("ad_campaigns", campaigns);

  const flights = [
    {
      id: "a7000000-0000-4000-8000-000000000011",
      org_id: orgId,
      campaign_id: "a6000000-0000-4000-8000-000000000001",
      creative_kit_id: "a5000000-0000-4000-8000-000000000001",
      inventory_format: "FOOTER_RIBBON",
      target_brand_ids: [brandId],
      target_platforms: ["FACEBOOK", "INSTAGRAM", "TELEGRAM"],
      included_categories: ["ALL"],
      excluded_categories: ["Crime", "Disaster", "Accident"],
      priority_tier: 2,
      sov_weight: 60,
      start_at_bst: new Date(now).toISOString(),
      end_at_bst: in14DaysIso,
      daily_post_cap: 12,
      total_post_cap: 168,
      status: "ACTIVE",
    },
    {
      id: "a7000000-0000-4000-8000-000000000012",
      org_id: orgId,
      campaign_id: "a6000000-0000-4000-8000-000000000003",
      creative_kit_id: "a5000000-0000-4000-8000-000000000003",
      inventory_format: "FOOTER_RIBBON",
      target_brand_ids: [brandId],
      target_platforms: ["FACEBOOK", "INSTAGRAM", "TELEGRAM"],
      included_categories: ["ALL"],
      excluded_categories: ["Crime", "Disaster", "Accident"],
      priority_tier: 2,
      sov_weight: 40,
      start_at_bst: new Date(now).toISOString(),
      end_at_bst: in14DaysIso,
      daily_post_cap: 10,
      total_post_cap: 140,
      status: "ACTIVE",
    },
    {
      id: "a7000000-0000-4000-8000-000000000013",
      org_id: orgId,
      campaign_id: "a6000000-0000-4000-8000-000000000001",
      creative_kit_id: "a5000000-0000-4000-8000-000000000001",
      inventory_format: "FLASH_TAKEOVER",
      target_brand_ids: [brandId],
      target_platforms: ["FACEBOOK", "INSTAGRAM"],
      included_categories: ["Economy", "Fintech", "Technology"],
      excluded_categories: ["Crime", "Disaster", "Accident"],
      priority_tier: 1,
      sov_weight: 100,
      start_at_bst: flashStartIso,
      end_at_bst: flashEndIso,
      daily_post_cap: 6,
      total_post_cap: 6,
      status: "SCHEDULED",
    },
  ];
  await upsertRows("ad_flights", flights);

  console.warn("[seed-solo-beta] 14-day closed beta profile seeded successfully.");
}

main().catch((err: unknown) => {
  console.error("[seed-solo-beta] Failed:", err);
  process.exit(1);
});
