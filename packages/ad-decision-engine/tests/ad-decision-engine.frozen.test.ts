import { describe, expect, it } from "vitest";
import {
  computeAffectedPendingDrafts,
  evaluateAdDecision,
  selectSponsorLogoVariant,
  type AdAdvertiser,
  type AdCreativeKitSpec,
  type AdDecisionEngineInput,
  type AdFlightCandidate,
  type PendingDraftSnapshot,
} from "../src/index.js";

const BRAND_ID = "b1000000-0000-4000-8000-000000000001";
const OTHER_BRAND_ID = "b2000000-0000-4000-8000-000000000002";

const BKASH_ADVERTISER: AdAdvertiser = {
  id: "adv-bkash",
  client_name: "bKash",
  competitor_block_keywords: ["Nagad", "Rocket", "Upay"],
  competitor_block_keywords_bn: ["নগদ", "রকেট", "উপায়"],
  active_status: true,
};

const GP_ADVERTISER: AdAdvertiser = {
  id: "adv-gp",
  client_name: "Grameenphone",
  competitor_block_keywords: ["Robi", "Banglalink", "Airtel"],
  competitor_block_keywords_bn: ["রবি", "বাংলালিংক"],
  active_status: true,
};

const HOUSE_ADVERTISER: AdAdvertiser = {
  id: "adv-house",
  client_name: "NewsPulse Research",
  competitor_block_keywords: [],
  competitor_block_keywords_bn: [],
  active_status: true,
};

function makeKit(id: string, advertiserId: string, slug: string): AdCreativeKitSpec {
  return {
    id,
    advertiser_id: advertiserId,
    logo_on_dark_svg_url: `https://cdn.newspulse.bd/sponsors/${slug}/on-dark.svg`,
    logo_on_light_svg_url: `https://cdn.newspulse.bd/sponsors/${slug}/on-light.svg`,
    logo_mono_svg_url: `https://cdn.newspulse.bd/sponsors/${slug}/mono.svg`,
    brand_accent_hex: slug === "bkash" ? "#E2136E" : "#0078CF",
    surface_tint_hex: slug === "bkash" ? "#1F0814" : "#0B1628",
    lockup_label_en: "PRESENTED BY",
    lockup_label_bn: "পরিবেশনায়",
    clearspace_px: 14,
    max_logo_height_px: 44,
  };
}

function makeFlight(overrides: Partial<AdFlightCandidate> = {}): AdFlightCandidate {
  const advertiser = overrides.advertiser ?? BKASH_ADVERTISER;
  const creative_kit =
    overrides.creative_kit ??
    makeKit(`kit-${advertiser.id}`, advertiser.id, advertiser.client_name.toLowerCase());
  return {
    id: "flight-bkash-p2",
    campaign_id: "camp-bkash",
    creative_kit_id: creative_kit.id,
    advertiser,
    creative_kit,
    inventory_format: "FOOTER_RIBBON",
    target_brand_ids: [BRAND_ID],
    target_platforms: ["INSTAGRAM", "FACEBOOK", "X", "LINKEDIN", "TELEGRAM"],
    included_categories: ["ALL"],
    excluded_categories: [],
    priority_tier: 2,
    sov_weight: 60,
    start_at_bst: "2026-12-21T00:00:00+06:00",
    end_at_bst: "2026-12-28T23:59:59+06:00",
    daily_post_cap: 20,
    today_delivered_count: 0,
    total_post_cap: 200,
    delivered_posts: 0,
    delivered_last_7d: 0,
    last_served_at: null,
    status: "ACTIVE",
    ...overrides,
  };
}

function makeInput(overrides: Partial<AdDecisionEngineInput> = {}): AdDecisionEngineInput {
  return {
    brand_id: BRAND_ID,
    brand_language: "BN",
    platform: "INSTAGRAM",
    category: "ECONOMY",
    surface_hex: "#0B0E14",
    now_iso: "2026-12-21T12:00:00+06:00",
    safety: {
      sponsor_safe: true,
      safety_confidence: 0.96,
      sentiment: "NEUTRAL",
      story_text: "বাংলাদেশ ব্যাংকের নতুন নীতিমালায় রপ্তানি আয় ১২ শতাংশ বেড়েছে।",
    },
    flights: [makeFlight()],
    ...overrides,
  };
}

describe("Step 1 — Tragedy & Brand-Safety Hard Gate (default-closed)", () => {
  it("blocks even a Priority 1 Flash Takeover when sponsor_safe is false", () => {
    const flash = makeFlight({
      id: "flight-flash-p1",
      priority_tier: 1,
      inventory_format: "FLASH_TAKEOVER",
    });
    const decision = evaluateAdDecision(
      makeInput({
        flights: [flash],
        safety: {
          sponsor_safe: false,
          safety_confidence: 0.99,
          sentiment: "NEUTRAL",
          story_text: "স্বাভাবিক অর্থনৈতিক সংবাদ",
        },
      }),
    );
    expect(decision.active).toBe(false);
    if (!decision.active) {
      expect(decision.reason).toBe("TRAGEDY_AD_BLOCKED");
      expect(decision.ad_slot_height_px).toBe(0);
    }
  });

  it("blocks when safety_confidence < 0.90 even if sponsor_safe is true", () => {
    const decision = evaluateAdDecision(
      makeInput({
        safety: {
          sponsor_safe: true,
          safety_confidence: 0.85,
          sentiment: "POSITIVE",
          story_text: "রপ্তানি আয় বেড়েছে।",
        },
      }),
    );
    expect(decision.active).toBe(false);
    if (!decision.active) {
      expect(decision.reason).toBe("TRAGEDY_AD_BLOCKED");
    }
  });

  it("fails closed when safety_confidence is missing or NaN", () => {
    const missing = evaluateAdDecision(
      makeInput({
        safety: {
          sponsor_safe: true,
          safety_confidence: undefined,
          sentiment: "NEUTRAL",
          story_text: "বাজার আপডেট।",
        },
      }),
    );
    const nanVal = evaluateAdDecision(
      makeInput({
        safety: {
          sponsor_safe: true,
          safety_confidence: Number.NaN,
          sentiment: "NEUTRAL",
          story_text: "বাজার আপডেট।",
        },
      }),
    );
    expect(missing.active).toBe(false);
    expect(nanVal.active).toBe(false);
    if (!missing.active && !nanVal.active) {
      expect(missing.reason).toBe("TRAGEDY_AD_BLOCKED");
      expect(nanVal.reason).toBe("TRAGEDY_AD_BLOCKED");
    }
  });

  it.each(["নিহত", "মৃত্যু", "আগুন", "দুর্ঘটনা", "হত্যা", "বন্যা"])(
    "blocks when story text contains Bangla crisis keyword '%s'",
    (keyword) => {
      const decision = evaluateAdDecision(
        makeInput({
          safety: {
            sponsor_safe: true,
            safety_confidence: 0.98,
            sentiment: "NEUTRAL",
            story_text: `ঢাকায় জরুরি সংবাদে ${keyword} সংক্রান্ত তথ্য পাওয়া গেছে।`,
          },
        }),
      );
      expect(decision.active).toBe(false);
      if (!decision.active) {
        expect(decision.reason).toBe("TRAGEDY_AD_BLOCKED");
      }
    },
  );

  it.each(["fatal", "killed", "crash", "fire", "bomb"])(
    "blocks when story text contains English crisis keyword '%s'",
    (keyword) => {
      const decision = evaluateAdDecision(
        makeInput({
          safety: {
            sponsor_safe: true,
            safety_confidence: 0.99,
            sentiment: "NEUTRAL",
            story_text: `Emergency responders reached the ${keyword.toUpperCase()} site downtown.`,
          },
        }),
      );
      expect(decision.active).toBe(false);
      if (!decision.active) {
        expect(decision.reason).toBe("TRAGEDY_AD_BLOCKED");
      }
    },
  );

  it.each(["TRAGEDY", "DISASTER", "FATALITY", "COMMUNAL_VIOLENCE"] as const)(
    "blocks when sentiment is %s",
    (sentiment) => {
      const decision = evaluateAdDecision(
        makeInput({
          safety: {
            sponsor_safe: true,
            safety_confidence: 0.99,
            sentiment,
            story_text: "অর্থনীতি ও বাজার বিশ্লেষণ।",
          },
        }),
      );
      expect(decision.active).toBe(false);
      if (!decision.active) {
        expect(decision.reason).toBe("TRAGEDY_AD_BLOCKED");
      }
    },
  );
});

describe("Step 2 — BST (Asia/Dhaka) Time-Window & Cap Eligibility", () => {
  it("enforces exact BST midnight start and 1-second post-end expiration", () => {
    const flight = makeFlight({
      start_at_bst: "2026-12-21T00:00:00+06:00",
      end_at_bst: "2026-12-21T23:59:59+06:00",
    });

    const oneSecEarly = evaluateAdDecision(
      makeInput({ now_iso: "2026-12-20T23:59:59+06:00", flights: [flight] }),
    );
    expect(oneSecEarly.active).toBe(false);

    const exactStart = evaluateAdDecision(
      makeInput({ now_iso: "2026-12-21T00:00:00+06:00", flights: [flight] }),
    );
    expect(exactStart.active).toBe(true);

    const exactStartUtc = evaluateAdDecision(
      makeInput({ now_iso: "2026-12-20T18:00:00Z", flights: [flight] }),
    );
    expect(exactStartUtc.active).toBe(true);

    const oneSecLate = evaluateAdDecision(
      makeInput({ now_iso: "2026-12-22T00:00:00+06:00", flights: [flight] }),
    );
    expect(oneSecLate.active).toBe(false);
  });

  it("excludes flights that reached daily_post_cap or total_post_cap", () => {
    const dailyCapped = makeFlight({
      id: "flight-daily-cap",
      daily_post_cap: 5,
      today_delivered_count: 5,
    });
    const totalCapped = makeFlight({
      id: "flight-total-cap",
      total_post_cap: 50,
      delivered_posts: 50,
    });
    const decision = evaluateAdDecision(makeInput({ flights: [dailyCapped, totalCapped] }));
    expect(decision.active).toBe(false);
    if (!decision.active) {
      expect(["CAP_REACHED", "NO_ELIGIBLE_FLIGHT"]).toContain(decision.reason);
    }
  });
});

describe("Step 3 — Brand, Platform & Category Targeting", () => {
  it("matches exact brand_id and platform and supports ALL wildcard", () => {
    const wrongBrand = makeFlight({ id: "wrong-brand", target_brand_ids: [OTHER_BRAND_ID] });
    const wrongPlatform = makeFlight({ id: "wrong-plat", target_platforms: ["LINKEDIN"] });
    const matching = makeFlight({
      id: "matching-all",
      target_brand_ids: [BRAND_ID],
      target_platforms: ["INSTAGRAM"],
      included_categories: ["ALL"],
    });

    const decision = evaluateAdDecision(
      makeInput({ category: "STARTUPS", flights: [wrongBrand, wrongPlatform, matching] }),
    );
    expect(decision.active).toBe(true);
    if (decision.active) {
      expect(decision.flight_id).toBe("matching-all");
    }
  });

  it("ensures excluded_categories strictly overrides included_categories", () => {
    const excluded = makeFlight({
      id: "flight-excluded-politics",
      included_categories: ["ALL"],
      excluded_categories: ["POLITICS"],
    });
    const decision = evaluateAdDecision(makeInput({ category: "POLITICS", flights: [excluded] }));
    expect(decision.active).toBe(false);
    if (!decision.active) {
      expect(decision.reason).toBe("NO_ELIGIBLE_FLIGHT");
    }
  });
});

describe("Step 4 — Bilingual Competitor Collision Firewall", () => {
  it.each([
    "নগদ-এর নতুন অফার বাজারে সাড়া ফেলেছে",
    "নগদের সেবা বাড়ছে সারাদেশে",
    "রকেটের নতুন ক্যাম্পেইন ঘোষণা",
    "NAGAD launches instant merchant settlement in Dhaka",
  ])("blocks bKash on colliding story text: %s", (storyText) => {
    const bkash = makeFlight({ id: "flight-bkash", advertiser: BKASH_ADVERTISER });
    const gp = makeFlight({ id: "flight-gp", advertiser: GP_ADVERTISER });
    const decision = evaluateAdDecision(
      makeInput({
        flights: [bkash, gp],
        safety: {
          sponsor_safe: true,
          safety_confidence: 0.96,
          sentiment: "POSITIVE",
          story_text: storyText,
        },
      }),
    );
    expect(decision.active).toBe(true);
    if (decision.active) {
      expect(decision.flight_id).toBe("flight-gp");
      expect(decision.decision_trace.collided_flight_ids).toContain("flight-bkash");
    }
  });

  it("returns COMPETITOR_COLLISION_ALL when every eligible advertiser collides", () => {
    const bkash = makeFlight({ id: "flight-bkash", advertiser: BKASH_ADVERTISER });
    const gp = makeFlight({ id: "flight-gp", advertiser: GP_ADVERTISER });
    const decision = evaluateAdDecision(
      makeInput({
        flights: [bkash, gp],
        safety: {
          sponsor_safe: true,
          safety_confidence: 0.96,
          sentiment: "NEUTRAL",
          story_text: "নগদের পাশাপাশি রবি ও বাংলালিংকের নতুন ডিজিটাল প্যাকেজ।",
        },
      }),
    );
    expect(decision.active).toBe(false);
    if (!decision.active) {
      expect(decision.reason).toBe("COMPETITOR_COLLISION_ALL");
    }
  });
});

describe("Step 5 — Priority Tier & 7-Day Rolling Deficit SoV Rotation", () => {
  it("always prefers Priority 1 Flash > Priority 2 Direct Paid > Priority 3 House Promo", () => {
    const p3 = makeFlight({ id: "flight-p3", advertiser: HOUSE_ADVERTISER, priority_tier: 3 });
    const p2 = makeFlight({ id: "flight-p2", advertiser: GP_ADVERTISER, priority_tier: 2 });
    const p1 = makeFlight({
      id: "flight-p1",
      advertiser: BKASH_ADVERTISER,
      priority_tier: 1,
      inventory_format: "FLASH_TAKEOVER",
    });

    const d1 = evaluateAdDecision(makeInput({ flights: [p3, p2, p1] }));
    expect(d1.active && d1.flight_id).toBe("flight-p1");

    const d2 = evaluateAdDecision(makeInput({ flights: [p3, p2] }));
    expect(d2.active && d2.flight_id).toBe("flight-p2");

    const d3 = evaluateAdDecision(makeInput({ flights: [p3] }));
    expect(d3.active && d3.flight_id).toBe("flight-p3");
  });

  it("converges deterministically to 60 +/- 1 and 40 +/- 1 across 100 consecutive posts", () => {
    const runSimulation = (): string[] => {
      const flightA = makeFlight({
        id: "flight-a-60",
        advertiser: BKASH_ADVERTISER,
        priority_tier: 2,
        sov_weight: 60,
        daily_post_cap: 200,
        total_post_cap: 200,
        delivered_last_7d: 0,
        last_served_at: null,
      });
      const flightB = makeFlight({
        id: "flight-b-40",
        advertiser: GP_ADVERTISER,
        priority_tier: 2,
        sov_weight: 40,
        daily_post_cap: 200,
        total_post_cap: 200,
        delivered_last_7d: 0,
        last_served_at: null,
      });
      const sequence: string[] = [];
      const baseMs = Date.parse("2026-12-21T06:00:00Z");

      for (let i = 0; i < 100; i += 1) {
        const nowIso = new Date(baseMs + i * 60_000).toISOString();
        const decision = evaluateAdDecision(
          makeInput({ now_iso: nowIso, flights: [flightA, flightB] }),
        );
        if (!decision.active) {
          throw new Error(`Expected active sponsor at step ${i}, got ${decision.reason}`);
        }
        sequence.push(decision.flight_id);
        if (decision.flight_id === "flight-a-60") {
          flightA.delivered_last_7d += 1;
          flightA.delivered_posts += 1;
          flightA.last_served_at = nowIso;
        } else {
          flightB.delivered_last_7d += 1;
          flightB.delivered_posts += 1;
          flightB.last_served_at = nowIso;
        }
      }
      return sequence;
    };

    const run1 = runSimulation();
    const run2 = runSimulation();
    expect(run1).toEqual(run2);

    const countA = run1.filter((id) => id === "flight-a-60").length;
    const countB = run1.filter((id) => id === "flight-b-40").length;
    expect(countA).toBeGreaterThanOrEqual(59);
    expect(countA).toBeLessThanOrEqual(61);
    expect(countB).toBeGreaterThanOrEqual(39);
    expect(countB).toBeLessThanOrEqual(41);
  });

  it("breaks equal SoV deficit ties deterministically by oldest last_served_at ASC", () => {
    const newer = makeFlight({
      id: "flight-newer",
      advertiser: BKASH_ADVERTISER,
      sov_weight: 50,
      delivered_last_7d: 5,
      last_served_at: "2026-12-21T10:00:00+06:00",
    });
    const older = makeFlight({
      id: "flight-older",
      advertiser: GP_ADVERTISER,
      sov_weight: 50,
      delivered_last_7d: 5,
      last_served_at: "2026-12-21T08:00:00+06:00",
    });
    const decision = evaluateAdDecision(makeInput({ flights: [newer, older] }));
    expect(decision.active).toBe(true);
    if (decision.active) {
      expect(decision.flight_id).toBe("flight-older");
    }
  });
});

describe("Step 6 — Luminance SVG Selection & Hot-Re-Render Diff Detection", () => {
  it("selects dark SVG on #0B0E14, light SVG on #F7F6F2, and language-matched lockup labels", () => {
    const kit = makeKit("kit-bkash", BKASH_ADVERTISER.id, "bkash");
    const darkPick = selectSponsorLogoVariant("#0B0E14", kit);
    expect(darkPick.variant).toBe("logo_on_dark_svg");
    expect(darkPick.url).toBe(kit.logo_on_dark_svg_url);

    const lightPick = selectSponsorLogoVariant("#F7F6F2", kit);
    expect(lightPick.variant).toBe("logo_on_light_svg");
    expect(lightPick.url).toBe(kit.logo_on_light_svg_url);

    const bnDecision = evaluateAdDecision(
      makeInput({ brand_language: "BN", surface_hex: "#0B0E14" }),
    );
    expect(bnDecision.active).toBe(true);
    if (bnDecision.active) {
      expect(bnDecision.lockup_label).toBe("পরিবেশনায়");
      expect(bnDecision.resolved_logo_svg_url).toBe(kit.logo_on_dark_svg_url);
    }

    const enDecision = evaluateAdDecision(
      makeInput({ brand_language: "EN", surface_hex: "#F7F6F2" }),
    );
    expect(enDecision.active).toBe(true);
    if (enDecision.active) {
      expect(enDecision.lockup_label).toBe("PRESENTED BY");
      expect(enDecision.resolved_logo_svg_url).toBe(kit.logo_on_light_svg_url);
    }
  });

  it("identifies ONLY pending drafts whose resolved flight changes on sponsor mutation", () => {
    const pausedBkash = makeFlight({
      id: "flight-bkash",
      advertiser: BKASH_ADVERTISER,
      status: "PAUSED",
    });
    const activeGp = makeFlight({
      id: "flight-gp",
      advertiser: GP_ADVERTISER,
      status: "ACTIVE",
    });

    const drafts: PendingDraftSnapshot[] = [
      {
        draft_id: "draft-affected",
        previous_flight_id: "flight-bkash",
        input: makeInput({ flights: [pausedBkash, activeGp] }),
      },
      {
        draft_id: "draft-unchanged-gp",
        previous_flight_id: "flight-gp",
        input: makeInput({ flights: [activeGp] }),
      },
      {
        draft_id: "draft-tragedy-blocked",
        previous_flight_id: null,
        input: makeInput({
          flights: [pausedBkash, activeGp],
          safety: {
            sponsor_safe: false,
            safety_confidence: 0.99,
            sentiment: "TRAGEDY",
            story_text: "ভয়াবহ অগ্নিকাণ্ডে নিহত।",
          },
        }),
      },
    ];

    const affected = computeAffectedPendingDrafts(drafts, {
      flight_id: "flight-bkash",
      change_type: "PAUSED",
    });

    expect(affected).toHaveLength(1);
    expect(affected[0]?.draft_id).toBe("draft-affected");
    expect(affected[0]?.previous_flight_id).toBe("flight-bkash");
    expect(affected[0]?.next_flight_id).toBe("flight-gp");
  });
});
