import { describe, expect, it } from "vitest";
import {
  applyCompetitorFirewall,
  flattenStoryClusterText,
  matchesCompetitorKeyword,
  normalizeForCollisionMatch,
  type AdFlightCandidate,
} from "./index.js";

function makeMinimalFlight(
  id: string,
  clientName: string,
  enBlock: string[],
  bnBlock: string[],
): AdFlightCandidate {
  return {
    id,
    campaign_id: `camp-${id}`,
    creative_kit_id: `kit-${id}`,
    advertiser: {
      id: `adv-${id}`,
      client_name: clientName,
      competitor_block_keywords: enBlock,
      competitor_block_keywords_bn: bnBlock,
      active_status: true,
    },
    creative_kit: {
      id: `kit-${id}`,
      advertiser_id: `adv-${id}`,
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
    daily_post_cap: 20,
    today_delivered_count: 0,
    total_post_cap: 200,
    delivered_posts: 0,
    delivered_last_7d: 0,
    last_served_at: null,
    status: "ACTIVE",
  };
}

describe("competitor-firewall extra edge-case unit tests", () => {
  it("normalizes hyphens, punctuation, ZWJ/ZWNJ, and English casing", () => {
    expect(normalizeForCollisionMatch("নগদ-এর নতুন অফার।")).toBe("নগদ এর নতুন অফার");
    expect(normalizeForCollisionMatch("ন\u200Cগ\u200Dদের 'নতুন' Robi's!")).toBe("নগদের নতুন robi s");
  });

  it("matches Bangla possessive and case suffixes cleanly", () => {
    const cases = [
      "নগদ আজ নতুন ফিচার এনেছে",
      "নগদের লেনদেন সীমা বেড়েছে",
      "নগদ-এর নতুন অফার চালু",
      "নগদকে সতর্ক করল কর্তৃপক্ষ",
      "নগদসহ অন্যান্য এমএফএস প্রতিষ্ঠান",
      "নগদ'র নতুন বিজ্ঞাপন",
      "রকেটের অ্যাপ আপডেট",
      "বাংলালিংকের নতুন ডেটা প্যাক",
    ];
    for (const c of cases) {
      const norm = normalizeForCollisionMatch(c);
      const hit =
        matchesCompetitorKeyword(norm, "নগদ") ||
        matchesCompetitorKeyword(norm, "রকেট") ||
        matchesCompetitorKeyword(norm, "বাংলালিংক");
      expect(hit).toBe(true);
    }
  });

  it("blocks English word-boundary false positives like 'microbiology' vs 'Robi'", () => {
    const normScience = normalizeForCollisionMatch(
      "Dhaka University expands microbiology and aerobic training labs.",
    );
    expect(matchesCompetitorKeyword(normScience, "Robi")).toBe(false);

    const normTelco1 = normalizeForCollisionMatch("Robi Axiata reports quarterly revenue growth.");
    const normTelco2 = normalizeForCollisionMatch("Robi's 4G expansion reaches rural markets.");
    expect(matchesCompetitorKeyword(normTelco1, "Robi")).toBe(true);
    expect(matchesCompetitorKeyword(normTelco2, "Robi")).toBe(true);
  });

  it("scans canonical_headline, extracted_entities[], and nested merged_facts_jsonb", () => {
    const bkash = makeMinimalFlight("bkash", "bKash", ["Nagad"], ["নগদ"]);
    const gp = makeMinimalFlight("gp", "Grameenphone", ["Robi"], ["রবি"]);

    const cluster = {
      canonical_headline: "ডিজিটাল পেমেন্ট খাতে নতুন রেকর্ড",
      extracted_entities: ["Bangladesh Bank"],
      merged_facts_jsonb: {
        summary: { note: "Leading wallet challenger was Nagad during Q4." },
        metrics: [{ label: "top_growth", value: 18 }],
      },
    };
    const flattened = flattenStoryClusterText(cluster);
    expect(flattened).toContain("Nagad");

    const res = applyCompetitorFirewall([bkash, gp], cluster);
    expect(res.eligibleFlights.map((f) => f.id)).toEqual(["gp"]);
    expect(res.blockedFlights).toEqual([
      { flightId: "bkash", advertiserName: "bKash", matchedKeyword: "Nagad" },
    ]);
  });

  it("detects Bangla keyword inside extracted_entities and returns structured audit trail", () => {
    const bkash = makeMinimalFlight("bkash", "bKash", ["Nagad"], ["নগদ"]);
    const res = applyCompetitorFirewall([bkash], {
      canonical_headline: "নতুন মোবাইল আর্থিক সেবা নীতিমালা",
      extracted_entities: ["নগদের"],
    });
    expect(res.eligibleFlights).toHaveLength(0);
    expect(res.blockedFlights).toEqual([
      { flightId: "bkash", advertiserName: "bKash", matchedKeyword: "নগদ" },
    ]);
  });
});
