import type { AdDecisionEngineInput, AdFlightCandidate } from "./types.js";

export const BST_TIMEZONE = "Asia/Dhaka" as const;

export type FlightRejectionReason =
  | "FLIGHT_NOT_ACTIVE"
  | "ADVERTISER_INACTIVE"
  | "INVALID_TIMESTAMP"
  | "BEFORE_BST_START"
  | "AFTER_BST_END"
  | "DAILY_CAP_REACHED"
  | "TOTAL_CAP_REACHED"
  | "BRAND_MISMATCH"
  | "PLATFORM_MISMATCH"
  | "CATEGORY_EXCLUDED"
  | "CATEGORY_NOT_INCLUDED";

export interface FlightEligibilityDiagnostic {
  flight_id: string;
  step: 2 | 3;
  reason: FlightRejectionReason;
  detail: string;
}

export interface EligibilityFilterResult {
  bstDateKey: string;
  eligibleAfterStep2: AdFlightCandidate[];
  eligibleAfterStep3: AdFlightCandidate[];
  anyCapReached: boolean;
  diagnostics: FlightEligibilityDiagnostic[];
}

const bstDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: BST_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * Resolve the exact calendar date (`YYYY-MM-DD`) in `Asia/Dhaka` (BST, UTC+6)
 * without relying on server-local timezone settings.
 */
export function getBstDateKey(isoTimestamp: string): string {
  const epochMs = Date.parse(isoTimestamp);
  if (!Number.isFinite(epochMs)) {
    throw new RangeError(`Invalid ISO timestamp for BST conversion: "${isoTimestamp}"`);
  }
  const parts = bstDateFormatter.formatToParts(new Date(epochMs));
  const year = parts.find((p) => p.type === "year")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  const day = parts.find((p) => p.type === "day")?.value ?? "";
  return `${year}-${month}-${day}`;
}

function normalizeToken(raw: string): string {
  return raw.trim().toUpperCase();
}

/**
 * Execute Steps 2 & 3 of the deterministic AdOps decision pipeline:
 * - Step 2: BST (`Asia/Dhaka`) time window, flight/advertiser status, daily & total caps
 * - Step 3: Exact brand ID, platform, `included_categories` (`'ALL'` wildcard), and `excluded_categories` override
 */
export function filterEligibleFlights(input: AdDecisionEngineInput): EligibilityFilterResult {
  const nowMs = Date.parse(input.now_iso);
  if (!Number.isFinite(nowMs)) {
    return {
      bstDateKey: "INVALID",
      eligibleAfterStep2: [],
      eligibleAfterStep3: [],
      anyCapReached: false,
      diagnostics: input.flights.map((flight) => ({
        flight_id: flight.id,
        step: 2 as const,
        reason: "INVALID_TIMESTAMP" as const,
        detail: `Invalid input.now_iso: "${input.now_iso}"`,
      })),
    };
  }

  const bstDateKey = getBstDateKey(input.now_iso);
  const targetPlatform = normalizeToken(input.platform);
  const targetCategory = normalizeToken(input.category);

  const eligibleAfterStep2: AdFlightCandidate[] = [];
  const eligibleAfterStep3: AdFlightCandidate[] = [];
  const diagnostics: FlightEligibilityDiagnostic[] = [];
  let anyCapReached = false;

  for (const flight of input.flights) {
    // --- Step 2: Status, BST Window, Daily & Total Caps ---
    if (flight.status !== "ACTIVE") {
      diagnostics.push({
        flight_id: flight.id,
        step: 2,
        reason: "FLIGHT_NOT_ACTIVE",
        detail: `status=${flight.status}`,
      });
      continue;
    }

    if (!flight.advertiser.active_status) {
      diagnostics.push({
        flight_id: flight.id,
        step: 2,
        reason: "ADVERTISER_INACTIVE",
        detail: `advertiser=${flight.advertiser.id}`,
      });
      continue;
    }

    const startMs = Date.parse(flight.start_at_bst);
    const endMs = Date.parse(flight.end_at_bst);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs)) {
      diagnostics.push({
        flight_id: flight.id,
        step: 2,
        reason: "INVALID_TIMESTAMP",
        detail: `start=${flight.start_at_bst} end=${flight.end_at_bst}`,
      });
      continue;
    }

    if (nowMs < startMs) {
      diagnostics.push({
        flight_id: flight.id,
        step: 2,
        reason: "BEFORE_BST_START",
        detail: `now=${bstDateKey} < start=${flight.start_at_bst}`,
      });
      continue;
    }

    if (nowMs > endMs) {
      diagnostics.push({
        flight_id: flight.id,
        step: 2,
        reason: "AFTER_BST_END",
        detail: `now=${bstDateKey} > end=${flight.end_at_bst}`,
      });
      continue;
    }

    if (flight.daily_post_cap !== null && flight.today_delivered_count >= flight.daily_post_cap) {
      anyCapReached = true;
      diagnostics.push({
        flight_id: flight.id,
        step: 2,
        reason: "DAILY_CAP_REACHED",
        detail: `${flight.today_delivered_count}/${flight.daily_post_cap} on ${bstDateKey} BST`,
      });
      continue;
    }

    if (flight.total_post_cap !== null && flight.delivered_posts >= flight.total_post_cap) {
      anyCapReached = true;
      diagnostics.push({
        flight_id: flight.id,
        step: 2,
        reason: "TOTAL_CAP_REACHED",
        detail: `${flight.delivered_posts}/${flight.total_post_cap}`,
      });
      continue;
    }

    eligibleAfterStep2.push(flight);

    // --- Step 3: Brand, Platform & Category Targeting ---
    if (!flight.target_brand_ids.includes(input.brand_id)) {
      diagnostics.push({
        flight_id: flight.id,
        step: 3,
        reason: "BRAND_MISMATCH",
        detail: `brand=${input.brand_id}`,
      });
      continue;
    }

    const platformMatched = flight.target_platforms.some(
      (p) => normalizeToken(p) === targetPlatform,
    );
    if (!platformMatched) {
      diagnostics.push({
        flight_id: flight.id,
        step: 3,
        reason: "PLATFORM_MISMATCH",
        detail: `platform=${targetPlatform}`,
      });
      continue;
    }

    const isExcluded = flight.excluded_categories.some((c) => normalizeToken(c) === targetCategory);
    if (isExcluded) {
      diagnostics.push({
        flight_id: flight.id,
        step: 3,
        reason: "CATEGORY_EXCLUDED",
        detail: `category=${targetCategory}`,
      });
      continue;
    }

    const isIncluded = flight.included_categories.some((c) => {
      const normalized = normalizeToken(c);
      return normalized === "ALL" || normalized === targetCategory;
    });
    if (!isIncluded) {
      diagnostics.push({
        flight_id: flight.id,
        step: 3,
        reason: "CATEGORY_NOT_INCLUDED",
        detail: `category=${targetCategory}`,
      });
      continue;
    }

    eligibleAfterStep3.push(flight);
  }

  return {
    bstDateKey,
    eligibleAfterStep2,
    eligibleAfterStep3,
    anyCapReached,
    diagnostics,
  };
}
