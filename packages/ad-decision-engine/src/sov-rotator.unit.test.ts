import { describe, expect, it } from "vitest";
import {
  commitReservedAdSlot,
  resolveAdForStoryFromDb,
  selectWinningFlightBySoV,
  type AdFlightCandidate,
  type AdResolverDbClient,
  type DbActiveFlightRow,
} from "./index.js";

function makeFlight(overrides: Partial<AdFlightCandidate>): AdFlightCandidate {
  return {
    id: overrides.id ?? "flight-default",
    campaign_id: "camp-1",
    creative_kit_id: "kit-1",
    advertiser: {
      id: "adv-1",
      client_name: "bKash",
      competitor_block_keywords: [],
      competitor_block_keywords_bn: [],
      active_status: true,
    },
    creative_kit: {
      id: "kit-1",
      advertiser_id: "adv-1",
      logo_on_dark_svg_url: "https://cdn.newspulse.bd/dark.svg",
      logo_on_light_svg_url: "https://cdn.newspulse.bd/light.svg",
      logo_mono_svg_url: "https://cdn.newspulse.bd/mono.svg",
      brand_accent_hex: "#E2136E",
      surface_tint_hex: "#1F0814",
      lockup_label_en: "PRESENTED BY",
      lockup_label_bn: "পরিবেশনায়",
      clearspace_px: 12,
      max_logo_height_px: 44,
    },
    inventory_format: "FOOTER_RIBBON",
    target_brand_ids: ["brand-1"],
    target_platforms: ["INSTAGRAM"],
    included_categories: ["ALL"],
    excluded_categories: [],
    priority_tier: 2,
    sov_weight: 50,
    start_at_bst: "2026-12-21T00:00:00+06:00",
    end_at_bst: "2026-12-28T23:59:59+06:00",
    daily_post_cap: 50,
    today_delivered_count: 0,
    total_post_cap: 500,
    delivered_posts: 0,
    delivered_last_7d: 0,
    last_served_at: null,
    status: "ACTIVE",
    ...overrides,
  };
}

describe("sov-rotator extra edge-case unit tests", () => {
  it("prioritizes never-served (null) over served, then oldest last_served_at, then flight.id ASC", () => {
    const served = makeFlight({
      id: "flight-a",
      sov_weight: 50,
      last_served_at: "2026-12-21T08:00:00Z",
    });
    const neverServedZ = makeFlight({ id: "flight-z", sov_weight: 50, last_served_at: null });
    const neverServedB = makeFlight({ id: "flight-b", sov_weight: 50, last_served_at: null });

    const res = selectWinningFlightBySoV([served, neverServedZ, neverServedB], {
      "flight-a": 4,
      "flight-z": 4,
      "flight-b": 4,
    });
    expect(res.winner?.id).toBe("flight-b");
  });

  it("supports external rolling7dDeliveryCounts map override", () => {
    const a = makeFlight({ id: "flight-a", sov_weight: 60, delivered_last_7d: 0 });
    const b = makeFlight({ id: "flight-b", sov_weight: 40, delivered_last_7d: 0 });

    const counts = new Map([
      ["flight-a", 7],
      ["flight-b", 3],
    ]);
    const res = selectWinningFlightBySoV([a, b], counts);
    expect(res.winner?.id).toBe("flight-b");
    expect(res.sovScores).toHaveLength(2);
  });

  it("resolves active flights + ledger counts via DbClient in < 25ms and commits atomic RPC", async () => {
    const rowA: DbActiveFlightRow = {
      id: "flight-a",
      campaign_id: "camp-a",
      creative_kit_id: "kit-a",
      inventory_format: "FOOTER_RIBBON",
      target_brand_ids: ["brand-1"],
      target_platforms: ["INSTAGRAM"],
      included_categories: ["ALL"],
      excluded_categories: [],
      priority_tier: 2,
      sov_weight: 60,
      start_at_bst: "2026-12-21T00:00:00+06:00",
      end_at_bst: "2026-12-28T23:59:59+06:00",
      daily_post_cap: 10,
      total_post_cap: 100,
      delivered_posts: 5,
      last_served_at: "2026-12-21T08:00:00Z",
      status: "ACTIVE",
      advertiser: {
        id: "adv-a",
        client_name: "bKash",
        competitor_block_keywords: ["Nagad"],
        competitor_block_keywords_bn: ["নগদ"],
        active_status: true,
      },
      creative_kit: makeFlight({}).creative_kit,
    };

    const reservedCalls: Array<{ flightId: string; orgId: string }> = [];
    const mockDb: AdResolverDbClient = {
      async fetchActiveFlights() {
        return { data: [rowA], error: null };
      },
      async fetchLedgerWindowCounts() {
        return {
          data: [{ flight_id: "flight-a", delivered_last_7d: 5, today_delivered_count: 1 }],
          error: null,
        };
      },
      async reserveAdFlightSlot(flightId, orgId) {
        reservedCalls.push({ flightId, orgId });
        return { data: true, error: null };
      },
    };

    const resolved = await resolveAdForStoryFromDb(mockDb, {
      orgId: "org-1",
      brandId: "brand-1",
      brandLanguage: "BN",
      platform: "INSTAGRAM",
      category: "ECONOMY",
      surfaceHex: "#0B0E14",
      nowIso: "2026-12-21T12:00:00+06:00",
      safety: {
        sponsor_safe: true,
        safety_confidence: 0.96,
        sentiment: "POSITIVE",
        story_text: "রপ্তানি আয় ১২ শতাংশ বেড়েছে।",
      },
    });
    expect(resolved.candidatesLoaded).toBe(1);
    expect(resolved.evaluationDurationMs).toBeLessThan(25);
    expect(resolved.decision.active).toBe(true);
    if (resolved.decision.active) {
      const committed = await commitReservedAdSlot(mockDb, {
        flightId: resolved.decision.flight_id,
        orgId: "org-1",
      });
      expect(committed.reserved).toBe(true);
      expect(reservedCalls).toEqual([{ flightId: "flight-a", orgId: "org-1" }]);
    }
  });
});
