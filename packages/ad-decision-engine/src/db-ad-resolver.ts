import { getBstDateKey } from "./eligibility-filter.js";
import { evaluateAdDecision } from "./index.js";
import type {
  AdAdvertiser,
  AdCreativeKitSpec,
  AdEngineDecision,
  AdFlightCandidate,
  AdFlightStatus,
  AdInventoryFormat,
  AdSafetyContext,
} from "./types.js";

/**
 * Minimal repository interface compatible with Supabase JS client (`supabase-js`)
 * while keeping `@newspulse/ad-decision-engine` 100% zero-runtime-dependency.
 */
export interface AdResolverQueryResult<T> {
  data: T[] | null;
  error: { message: string } | null;
}

export interface AdResolverDbClient {
  fetchActiveFlights(orgId: string): Promise<AdResolverQueryResult<DbActiveFlightRow>>;
  fetchLedgerWindowCounts(
    orgId: string,
    sinceUtcIso: string,
    bstTodayKey: string,
  ): Promise<AdResolverQueryResult<DbLedgerCountRow>>;
  reserveAdFlightSlot(
    flightId: string,
    orgId: string,
  ): Promise<{ data: unknown; error: { message: string } | null }>;
}

export interface DbActiveFlightRow {
  id: string;
  campaign_id: string;
  creative_kit_id: string;
  inventory_format: AdInventoryFormat;
  target_brand_ids: string[];
  target_platforms: string[];
  included_categories: string[];
  excluded_categories: string[];
  priority_tier: 1 | 2 | 3;
  sov_weight: number;
  start_at_bst: string;
  end_at_bst: string;
  daily_post_cap: number | null;
  total_post_cap: number | null;
  delivered_posts: number;
  last_served_at: string | null;
  status: AdFlightStatus;
  advertiser: AdAdvertiser;
  creative_kit: AdCreativeKitSpec;
}

export interface DbLedgerCountRow {
  flight_id: string;
  delivered_last_7d: number;
  today_delivered_count: number;
}

export interface ResolveAdFromDbInput {
  orgId: string;
  brandId: string;
  brandLanguage: "BN" | "EN" | "BILINGUAL";
  platform: string;
  category: string;
  surfaceHex: string;
  nowIso: string;
  safety: AdSafetyContext;
}

export interface ResolveAdFromDbResult {
  decision: AdEngineDecision;
  candidatesLoaded: number;
  evaluationDurationMs: number;
}

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Load active flights + 7-day rolling ledger counts from Supabase and execute the
 * pure deterministic 6-step AdOps engine in `< 25ms`.
 */
export async function resolveAdForStoryFromDb(
  client: AdResolverDbClient,
  input: ResolveAdFromDbInput,
): Promise<ResolveAdFromDbResult> {
  const nowMs = Date.parse(input.nowIso);
  if (!Number.isFinite(nowMs)) {
    throw new RangeError(`Invalid nowIso passed to resolveAdForStoryFromDb: "${input.nowIso}"`);
  }

  const since7dIso = new Date(nowMs - SEVEN_DAYS_MS).toISOString();
  const bstTodayKey = getBstDateKey(input.nowIso);

  const [flightsRes, countsRes] = await Promise.all([
    client.fetchActiveFlights(input.orgId),
    client.fetchLedgerWindowCounts(input.orgId, since7dIso, bstTodayKey),
  ]);

  if (flightsRes.error) {
    throw new Error(`Failed loading active ad_flights: ${flightsRes.error.message}`);
  }
  if (countsRes.error) {
    throw new Error(`Failed loading ad_delivery_ledger counts: ${countsRes.error.message}`);
  }

  const countMap = new Map<string, DbLedgerCountRow>();
  for (const row of countsRes.data ?? []) {
    countMap.set(row.flight_id, row);
  }

  const candidates: AdFlightCandidate[] = (flightsRes.data ?? []).map((row) => {
    const counts = countMap.get(row.id);
    return {
      id: row.id,
      campaign_id: row.campaign_id,
      creative_kit_id: row.creative_kit_id,
      advertiser: row.advertiser,
      creative_kit: row.creative_kit,
      inventory_format: row.inventory_format,
      target_brand_ids: row.target_brand_ids,
      target_platforms: row.target_platforms,
      included_categories: row.included_categories,
      excluded_categories: row.excluded_categories,
      priority_tier: row.priority_tier,
      sov_weight: row.sov_weight,
      start_at_bst: row.start_at_bst,
      end_at_bst: row.end_at_bst,
      daily_post_cap: row.daily_post_cap,
      today_delivered_count: counts?.today_delivered_count ?? 0,
      total_post_cap: row.total_post_cap,
      delivered_posts: row.delivered_posts,
      delivered_last_7d: counts?.delivered_last_7d ?? 0,
      last_served_at: row.last_served_at,
      status: row.status,
    };
  });

  const evalStart = performance.now();
  const decision = evaluateAdDecision({
    brand_id: input.brandId,
    brand_language: input.brandLanguage,
    platform: input.platform,
    category: input.category,
    surface_hex: input.surfaceHex,
    now_iso: input.nowIso,
    safety: input.safety,
    flights: candidates,
  });
  const evaluationDurationMs = Number((performance.now() - evalStart).toFixed(3));

  return {
    decision,
    candidatesLoaded: candidates.length,
    evaluationDurationMs,
  };
}

/**
 * Commit an ad slot reservation atomically via PostgreSQL `reserve_ad_flight_slot`
 * (`SELECT ... FOR UPDATE` cap safety against concurrent BullMQ workers).
 */
export async function commitReservedAdSlot(
  client: AdResolverDbClient,
  params: { flightId: string; orgId: string },
): Promise<{ reserved: boolean; rawResult: unknown }> {
  const res = await client.reserveAdFlightSlot(params.flightId, params.orgId);
  if (res.error) {
    return { reserved: false, rawResult: res.error };
  }
  const reserved = res.data === true || (typeof res.data === "object" && res.data !== null);
  return { reserved, rawResult: res.data };
}
