import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "../src/database.types.js";

const SUPABASE_URL = process.env["SUPABASE_URL"] ?? "http://127.0.0.1:54321";
const SUPABASE_ANON_KEY = process.env["SUPABASE_ANON_KEY"] ?? "";
const SUPABASE_SERVICE_ROLE_KEY = process.env["SUPABASE_SERVICE_ROLE_KEY"] ?? "";

const ORG_A = "a0000000-0000-4000-8000-000000000001";
const ORG_B = "b0000000-0000-4000-8000-000000000001";
const BRAND_A = "a1000000-0000-4000-8000-000000000001";
const ADV_A = "a4000000-0000-4000-8000-000000000001";
const KIT_A = "a5000000-0000-4000-8000-000000000001";
const CAMP_A = "a6000000-0000-4000-8000-000000000001";
const FLIGHT_A = "a7000000-0000-4000-8000-000000000001";
const SOURCE_A = "a3000000-0000-4000-8000-000000000001";

const VECTOR_DIM = 768;

function makeUnitVector(components: Array<[index: number, value: number]>): string {
  const arr = new Array<number>(VECTOR_DIM).fill(0);
  for (const [idx, val] of components) {
    arr[idx] = val;
  }
  return `[${arr.join(",")}]`;
}

function percentile(sortedMs: number[], p: number): number {
  if (sortedMs.length === 0) return 0;
  const idx = Math.min(sortedMs.length - 1, Math.ceil((p / 100) * sortedMs.length) - 1);
  return sortedMs[idx] ?? 0;
}

describe("Live Supabase Security, Immutability, HNSW & Concurrency Suite", () => {
  let admin: SupabaseClient<Database>;
  let clientA: SupabaseClient<Database>;
  let clientAEditor: SupabaseClient<Database>;
  let clientB: SupabaseClient<Database>;

  const createdUserIds: string[] = [];
  let brandBId = "";
  let flightBId = "";
  let ledgerRowAId = "";
  let testPostAId = "";
  let testClusterAId = "";
  let testSocialAId = "";
  let concurrencyFlightId = "";
  const hnswClusterIds: string[] = [];
  const hnswArticleIds: string[] = [];

  beforeAll(async () => {
    if (!SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error(
        "SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY must be set in env for live DB integration tests.",
      );
    }

    const clientOpts = { auth: { autoRefreshToken: false, persistSession: false } };
    admin = createClient<Database>(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, clientOpts);
    clientA = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, clientOpts);
    clientAEditor = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, clientOpts);
    clientB = createClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, clientOpts);

    const runId = Date.now().toString(36);
    const pw = `Test!${runId}Aa9`;

    // Helper to create confirmed auth user + org membership + sign in for real JWT
    async function provisionUser(
      email: string,
      orgId: string,
      role: Database["public"]["Enums"]["org_member_role"],
      client: SupabaseClient<Database>,
    ): Promise<string> {
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email,
        password: pw,
        email_confirm: true,
      });
      if (createErr || !created.user) {
        throw new Error(`Failed to create user ${email}: ${createErr?.message ?? "no user"}`);
      }
      createdUserIds.push(created.user.id);

      const { error: memErr } = await admin.from("org_members").insert({
        org_id: orgId,
        user_id: created.user.id,
        role,
      });
      if (memErr) {
        throw new Error(`Failed to insert org_member for ${email}: ${memErr.message}`);
      }

      const { error: signInErr } = await client.auth.signInWithPassword({ email, password: pw });
      if (signInErr) {
        throw new Error(`Failed to sign in ${email}: ${signInErr.message}`);
      }
      return created.user.id;
    }

    await provisionUser(`owner-a-${runId}@dhakapulse.test`, ORG_A, "OWNER", clientA);
    await provisionUser(`editor-a-${runId}@dhakapulse.test`, ORG_A, "EDITOR", clientAEditor);
    await provisionUser(`owner-b-${runId}@rivalmedia.test`, ORG_B, "OWNER", clientB);

    // Seed Org B isolation fixtures (brand + advertiser + kit + campaign + flight)
    const { data: brandB, error: bErr } = await admin
      .from("brands")
      .insert({ org_id: ORG_B, name: "Rival Pulse", slug: `rival-pulse-${runId}` })
      .select("id")
      .single();
    if (bErr) throw bErr;
    brandBId = brandB.id;

    const { data: advB, error: advBErr } = await admin
      .from("pr_advertisers")
      .insert({ org_id: ORG_B, client_name: `RivalBank-${runId}`, industry_vertical: "BANKING" })
      .select("id")
      .single();
    if (advBErr) throw advBErr;

    const { data: kitB, error: kitBErr } = await admin
      .from("ad_creative_kits")
      .insert({
        org_id: ORG_B,
        advertiser_id: advB.id,
        kit_name: "Rival Kit",
        logo_on_dark_svg_url: "https://assets.rival.example/dark.svg",
        logo_on_light_svg_url: "https://assets.rival.example/light.svg",
        logo_mono_svg_url: "https://assets.rival.example/mono.svg",
        brand_accent_hex: "#123456",
        surface_tint_hex: "#000000",
      })
      .select("id")
      .single();
    if (kitBErr) throw kitBErr;

    const { data: campB, error: campBErr } = await admin
      .from("ad_campaigns")
      .insert({
        org_id: ORG_B,
        advertiser_id: advB.id,
        campaign_title: "Rival Campaign",
        billing_model: "FIXED_FLIGHT",
        contracted_value_bdt: 100000,
        status: "ACTIVE",
      })
      .select("id")
      .single();
    if (campBErr) throw campBErr;

    const { data: flB, error: flBErr } = await admin
      .from("ad_flights")
      .insert({
        org_id: ORG_B,
        campaign_id: campB.id,
        creative_kit_id: kitB.id,
        inventory_format: "FOOTER_RIBBON",
        target_brand_ids: [brandBId],
        target_platforms: ["INSTAGRAM"],
        priority_tier: 1,
        sov_weight: 100,
        start_at_bst: new Date(Date.now() - 3600_000).toISOString(),
        end_at_bst: new Date(Date.now() + 86400_000).toISOString(),
        status: "ACTIVE",
      })
      .select("id")
      .single();
    if (flBErr) throw flBErr;
    flightBId = flB.id;

    // Seed Org A cluster + generated_post + social_account + ledger row
    const { data: clusterA, error: cErr } = await admin
      .from("story_clusters")
      .insert({
        org_id: ORG_A,
        canonical_headline: `Dhaka fintech update ${runId}`,
        category: "Economy",
        sponsor_safe: true,
        safety_confidence: 0.96,
        risk_tier: "TIER_1_AUTO",
      })
      .select("id")
      .single();
    if (cErr) throw cErr;
    testClusterAId = clusterA.id;

    const { data: postA, error: pErr } = await admin
      .from("generated_posts")
      .insert({
        org_id: ORG_A,
        cluster_id: testClusterAId,
        brand_id: BRAND_A,
        token_version: "2.4.0",
        editorial_payload_jsonb: { headline: "Test post" },
        fact_audit_jsonb: { passed: true },
      })
      .select("id")
      .single();
    if (pErr) throw pErr;
    testPostAId = postA.id;

    const { data: socialA, error: sErr } = await admin
      .from("social_accounts")
      .insert({
        org_id: ORG_A,
        brand_id: BRAND_A,
        platform: "TELEGRAM",
        external_account_id: `tg-${runId}`,
        account_name: "Business Pulse TG",
        encrypted_access_token: "ciphertext-must-not-leak-to-editor",
        token_iv: "iv-test",
        token_auth_tag: "tag-test",
      })
      .select("id")
      .single();
    if (sErr) throw sErr;
    testSocialAId = socialA.id;

    const { data: ledgerA, error: lErr } = await admin
      .from("ad_delivery_ledger")
      .insert({
        org_id: ORG_A,
        flight_id: FLIGHT_A,
        creative_kit_id: KIT_A,
        generated_post_id: testPostAId,
        brand_id: BRAND_A,
        platform: "INSTAGRAM",
        rendered_asset_r2_url: "https://assets.newspulse.example/renders/test-ledger.png",
        verified_hash: `sha256:test-${runId}-0123456789`,
      })
      .select("id")
      .single();
    if (lErr) throw lErr;
    ledgerRowAId = ledgerA.id;
  });

  afterAll(async () => {
    // Cleanup non-immutable test records via admin; note ledger rows cannot be deleted
    // even by service_role because of the BEFORE DELETE immutability trigger (intended!).
    if (hnswArticleIds.length > 0) {
      await admin.from("raw_articles").delete().in("id", hnswArticleIds);
    }
    if (hnswClusterIds.length > 0) {
      await admin.from("story_clusters").delete().in("id", hnswClusterIds);
    }
    if (concurrencyFlightId) {
      await admin.from("ad_flights").delete().eq("id", concurrencyFlightId);
    }
    if (testSocialAId) {
      await admin.from("social_accounts").delete().eq("id", testSocialAId);
    }
    if (brandBId) {
      await admin.from("ad_campaigns").delete().eq("org_id", ORG_B);
      await admin.from("ad_creative_kits").delete().eq("org_id", ORG_B);
      await admin.from("pr_advertisers").delete().eq("org_id", ORG_B);
      await admin.from("brands").delete().eq("id", brandBId);
    }
    for (const uid of createdUserIds) {
      await admin.auth.admin.deleteUser(uid);
    }
  });

  describe("1. Cross-Tenant RLS Isolation Audit", () => {
    it("allows User A to read Org A brands, flights, and ledger rows while blocking Org B reads", async () => {
      const aBrands = await clientA.from("brands").select("id").eq("id", BRAND_A);
      expect(aBrands.error).toBeNull();
      expect(aBrands.data).toHaveLength(1);

      const aFlights = await clientA.from("ad_flights").select("id").eq("id", FLIGHT_A);
      expect(aFlights.error).toBeNull();
      expect(aFlights.data).toHaveLength(1);

      const aLedger = await clientA.from("ad_delivery_ledger").select("id").eq("id", ledgerRowAId);
      expect(aLedger.error).toBeNull();
      expect(aLedger.data).toHaveLength(1);

      // Querying Org B IDs as User A MUST return zero rows
      const crossBrand = await clientA.from("brands").select("id").eq("id", brandBId);
      expect(crossBrand.error).toBeNull();
      expect(crossBrand.data).toHaveLength(0);

      const crossFlight = await clientA.from("ad_flights").select("id").eq("id", flightBId);
      expect(crossFlight.error).toBeNull();
      expect(crossFlight.data).toHaveLength(0);

      const crossOrg = await clientA.from("organizations").select("id").eq("id", ORG_B);
      expect(crossOrg.error).toBeNull();
      expect(crossOrg.data).toHaveLength(0);

      // Confirm User B sees Org B brand and ZERO Org A brands
      const bOwn = await clientB.from("brands").select("id").eq("id", brandBId);
      expect(bOwn.data).toHaveLength(1);
      const bCross = await clientB.from("brands").select("id").eq("id", BRAND_A);
      expect(bCross.data).toHaveLength(0);
    });

    it("blocks User A from INSERT, UPDATE, or DELETE targeting Org B across tables", async () => {
      const insertAttempts = await Promise.all([
        clientA.from("brands").insert({ org_id: ORG_B, name: "Spoof", slug: "spoof-brand" }),
        clientA
          .from("news_sources")
          .insert({ org_id: ORG_B, name: "Spoof", domain: "spoof.test", language: "EN" }),
        clientA
          .from("pr_advertisers")
          .insert({ org_id: ORG_B, client_name: "SpoofAdv", industry_vertical: "FINTECH" }),
        clientA.from("story_clusters").insert({ org_id: ORG_B, canonical_headline: "Spoof story" }),
        clientA.from("visual_assets").insert({
          org_id: ORG_B,
          r2_url: "https://assets.example/spoof.jpg",
          license_tier: "OWNED_ORIGINAL",
          source_attribution: "spoof",
          width: 100,
          height: 100,
        }),
      ]);
      for (const res of insertAttempts) {
        expect(res.error).not.toBeNull();
        expect(res.error?.code).toBe("42501");
      }

      // UPDATE / DELETE targeting Org B must affect zero rows
      const updBrand = await clientA
        .from("brands")
        .update({ name: "Hacked" })
        .eq("id", brandBId)
        .select("id");
      expect(updBrand.data ?? []).toHaveLength(0);

      const delBrand = await clientA.from("brands").delete().eq("id", brandBId).select("id");
      expect(delBrand.data ?? []).toHaveLength(0);

      const updFlight = await clientA
        .from("ad_flights")
        .update({ sov_weight: 1 })
        .eq("id", flightBId)
        .select("id");
      expect(updFlight.data ?? []).toHaveLength(0);

      // Confirm Org B brand intact
      const verifyB = await admin.from("brands").select("name").eq("id", brandBId).single();
      expect(verifyB.data?.name).toBe("Rival Pulse");
    });

    it("blocks EDITOR from modifying ad_campaigns or reading raw social_accounts ciphertexts", async () => {
      const edUpdateCamp = await clientAEditor
        .from("ad_campaigns")
        .update({ campaign_title: "Tampered by Editor" })
        .eq("id", CAMP_A)
        .select("id");
      expect(edUpdateCamp.data ?? []).toHaveLength(0);

      const edInsertCamp = await clientAEditor.from("ad_campaigns").insert({
        org_id: ORG_A,
        advertiser_id: ADV_A,
        campaign_title: "Illegal Editor Campaign",
        billing_model: "PER_POST",
        contracted_value_bdt: 100,
      });
      expect(edInsertCamp.error).not.toBeNull();
      expect(edInsertCamp.error?.code).toBe("42501");

      const edReadTokens = await clientAEditor
        .from("social_accounts")
        .select("id, encrypted_access_token")
        .eq("id", testSocialAId);
      expect(edReadTokens.error).toBeNull();
      expect(edReadTokens.data).toHaveLength(0);

      // Confirm OWNER can still read safe metadata view without ciphertext columns
      const ownerPublic = await clientA
        .from("social_accounts_public")
        .select("id, platform, status, needs_rotation")
        .eq("id", testSocialAId)
        .single();
      expect(ownerPublic.error).toBeNull();
      expect(ownerPublic.data?.platform).toBe("TELEGRAM");
    });
  });

  describe("2. ad_delivery_ledger Immutability Test", () => {
    it("blocks DELETE even for OWNER and service_role trigger, blocks commercial UPDATE, allows telemetry UPDATE", async () => {
      // OWNER DELETE affects 0 rows (no DELETE policy)
      const ownerDel = await clientA
        .from("ad_delivery_ledger")
        .delete()
        .eq("id", ledgerRowAId)
        .select("id");
      expect(ownerDel.data ?? []).toHaveLength(0);

      // Even service_role (bypasses RLS) MUST be hard-blocked by BEFORE DELETE trigger!
      const adminDel = await admin.from("ad_delivery_ledger").delete().eq("id", ledgerRowAId);
      expect(adminDel.error).not.toBeNull();
      expect(adminDel.error?.code).toBe("42501");

      // Commercial field mutations MUST fail via BEFORE UPDATE trigger
      const badFlightUpdate = await clientA
        .from("ad_delivery_ledger")
        .update({ flight_id: flightBId })
        .eq("id", ledgerRowAId);
      expect(badFlightUpdate.error).not.toBeNull();
      expect(badFlightUpdate.error?.code).toBe("42501");

      const badUrlUpdate = await clientA
        .from("ad_delivery_ledger")
        .update({ rendered_asset_r2_url: "https://evil.example/tampered.png" })
        .eq("id", ledgerRowAId);
      expect(badUrlUpdate.error).not.toBeNull();
      expect(badUrlUpdate.error?.code).toBe("42501");

      // Telemetry updates MUST succeed
      const goodUpdate = await clientA
        .from("ad_delivery_ledger")
        .update({
          reach_24h: 18420,
          impressions_48h: 41250,
          engagement_48h: 2890,
        })
        .eq("id", ledgerRowAId)
        .select("reach_24h, impressions_48h, engagement_48h")
        .single();
      expect(goodUpdate.error).toBeNull();
      expect(goodUpdate.data?.reach_24h).toBe(18420);
      expect(goodUpdate.data?.impressions_48h).toBe(41250);
      expect(goodUpdate.data?.engagement_48h).toBe(2890);
    });
  });

  describe("3. HNSW pgvector Clustering Performance Test", () => {
    it("matches near-duplicate (~0.08 cosine distance) in < 50ms p95 across 1,000 vectors / 200 clusters and rejects unrelated (~0.42)", async () => {
      const targetClusterIdx = 42;
      const runTag = Date.now().toString(36);

      // Insert 200 mutually orthogonal normalized 768-dim cluster centroids
      const clusterBatch = Array.from({ length: 200 }, (_, i) => ({
        org_id: ORG_A,
        canonical_headline: `HNSW Cluster ${runTag} #${i}`,
        category: "Economy",
        centroid_embedding: makeUnitVector([[i, 1]]),
        status: "NEW" as const,
      }));
      const { data: insertedClusters, error: clErr } = await admin
        .from("story_clusters")
        .insert(clusterBatch)
        .select("id");
      if (clErr) throw clErr;
      for (const c of insertedClusters) hnswClusterIds.push(c.id);
      const targetClusterId = insertedClusters[targetClusterIdx]?.id ?? "";
      expect(targetClusterId).not.toBe("");

      // Insert 1,000 synthetic normalized 768-dim article vectors across those 200 clusters
      const articleBatch = Array.from({ length: 1000 }, (_, i) => {
        const clusterAxis = i % 200;
        const noiseAxis = 200 + (i % 450);
        const primary = 0.98;
        const secondary = Math.sqrt(1 - primary * primary);
        const canonicalUrl = `https://example.test/hnsw/${runTag}/${i}`;
        return {
          org_id: ORG_A,
          source_id: SOURCE_A,
          canonical_url: canonicalUrl,
          url_hash: createHash("sha256").update(canonicalUrl).digest("hex"),
          title: `Synthetic Article ${i}`,
          language: "EN" as const,
          extraction_method: "RSS" as const,
          embedding: makeUnitVector([
            [clusterAxis, primary],
            [noiseAxis, secondary],
          ]),
        };
      });

      // Batch inserts (250 rows each)
      for (let offset = 0; offset < articleBatch.length; offset += 250) {
        const slice = articleBatch.slice(offset, offset + 250);
        const { data: insertedArts, error: aErr } = await admin
          .from("raw_articles")
          .insert(slice)
          .select("id");
        if (aErr) throw aErr;
        for (const a of insertedArts) hnswArticleIds.push(a.id);
      }
      expect(hnswArticleIds).toHaveLength(1000);

      // Near-duplicate query: cosine similarity = 0.92 => cosine distance = 0.08
      const nearCos = 0.92;
      const nearSin = Math.sqrt(1 - nearCos * nearCos);
      const nearQueryVec = makeUnitVector([
        [targetClusterIdx, nearCos],
        [700, nearSin],
      ]);

      // Warmup query + 20 timed RPC queries for p95 latency measurement
      await clientA.rpc("match_story_cluster", {
        p_org_id: ORG_A,
        p_embedding: nearQueryVec,
        p_max_distance: 0.15,
        p_lookback_hours: 36,
      });

      const latenciesMs: number[] = [];
      for (let i = 0; i < 20; i += 1) {
        const t0 = performance.now();
        const { data, error } = await clientA.rpc("match_story_cluster", {
          p_org_id: ORG_A,
          p_embedding: nearQueryVec,
          p_max_distance: 0.15,
          p_lookback_hours: 36,
        });
        const elapsed = performance.now() - t0;
        latenciesMs.push(elapsed);
        expect(error).toBeNull();
        expect(data).toHaveLength(1);
        expect(data?.[0]?.cluster_id).toBe(targetClusterId);
        expect(data?.[0]?.cosine_distance ?? 1).toBeCloseTo(0.08, 2);
      }

      latenciesMs.sort((a, b) => a - b);
      const p50 = percentile(latenciesMs, 50);
      const p95 = percentile(latenciesMs, 95);
      const maxMs = latenciesMs[latenciesMs.length - 1] ?? 0;
      process.stdout.write(
        `[HNSW 1000vec/200cl] p50=${p50.toFixed(2)}ms p95=${p95.toFixed(2)}ms max=${maxMs.toFixed(2)}ms\n`,
      );
      expect(p95).toBeLessThan(50);

      // Unrelated query: cosine similarity = 0.58 => cosine distance = 0.42
      const farCos = 0.58;
      const farSin = Math.sqrt(1 - farCos * farCos);
      const farQueryVec = makeUnitVector([
        [targetClusterIdx, farCos],
        [701, farSin],
      ]);
      const { data: farData, error: farErr } = await clientA.rpc("match_story_cluster", {
        p_org_id: ORG_A,
        p_embedding: farQueryVec,
        p_max_distance: 0.15,
        p_lookback_hours: 36,
      });
      expect(farErr).toBeNull();
      expect(farData).toHaveLength(0);
    });
  });

  describe("4. Atomic Ad Cap Concurrency Test", () => {
    it("delivers EXACTLY 5 of 20 concurrent reserve_ad_flight_slot calls and transitions flight to EXHAUSTED", async () => {
      const { data: flight, error: fErr } = await admin
        .from("ad_flights")
        .insert({
          org_id: ORG_A,
          campaign_id: CAMP_A,
          creative_kit_id: KIT_A,
          inventory_format: "HEADER_PILL",
          target_brand_ids: [BRAND_A],
          target_platforms: ["INSTAGRAM"],
          priority_tier: 1,
          sov_weight: 100,
          start_at_bst: new Date(Date.now() - 3600_000).toISOString(),
          end_at_bst: new Date(Date.now() + 86400_000).toISOString(),
          daily_post_cap: 5,
          total_post_cap: 5,
          status: "ACTIVE",
        })
        .select("id")
        .single();
      if (fErr) throw fErr;
      concurrencyFlightId = flight.id;

      // Fire 20 concurrent atomic reservation RPC calls
      const results = await Promise.all(
        Array.from({ length: 20 }, () =>
          clientA.rpc("reserve_ad_flight_slot", {
            p_flight_id: concurrencyFlightId,
            p_org_id: ORG_A,
          }),
        ),
      );

      let succeeded = 0;
      let rejected = 0;
      for (const r of results) {
        expect(r.error).toBeNull();
        const row = r.data?.[0];
        expect(row).toBeDefined();
        if (row?.reserved) succeeded += 1;
        else rejected += 1;
      }

      expect(succeeded).toBe(5);
      expect(rejected).toBe(15);

      const { data: finalFlight, error: ffErr } = await admin
        .from("ad_flights")
        .select("delivered_posts, status")
        .eq("id", concurrencyFlightId)
        .single();
      expect(ffErr).toBeNull();
      expect(finalFlight?.delivered_posts).toBe(5);
      expect(finalFlight?.status).toBe("EXHAUSTED");
    });
  });
});
