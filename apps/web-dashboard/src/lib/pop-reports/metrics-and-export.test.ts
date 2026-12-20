import { describe, expect, it } from "vitest";
import { UTF8_BOM, buildPopCsv, buildPopReportHtml, computePopKpis } from "./metrics-and-export";
import type { PopLedgerRow } from "./types";

const SAMPLE_ROWS: PopLedgerRow[] = [
  {
    id: "led-1",
    flightId: "fl-1",
    campaignId: "camp-1",
    campaignTitle: "bKash Festive Cashback",
    contractedValueBdt: 150000,
    advertiserId: "adv-bkash",
    advertiserName: "bKash",
    brandId: "brand-bp",
    brandName: "Business Pulse BD",
    platform: "ig_magazine_4_5_v2",
    headline: "নীতি সুদহার ৫০ বিপিএস বাড়িয়ে ১০% করল বাংলাদেশ ব্যাংক",
    renderedAssetR2Url: "https://r2.newspulse.dev/renders/bkash-1.jpg",
    livePostUrl: "https://instagram.com/p/demo1",
    publishedAtBst: "2026-12-20 22:00 BST",
    reach24h: 45000,
    impressions48h: 60000,
    engagement48h: 3200,
    verifiedHash: "abcdef1234567890fedcba",
  },
  {
    id: "led-2",
    flightId: "fl-1",
    campaignId: "camp-1",
    campaignTitle: "bKash Festive Cashback",
    contractedValueBdt: 150000,
    advertiserId: "adv-bkash",
    advertiserName: "bKash",
    brandId: "brand-bp",
    brandName: "Business Pulse BD",
    platform: "fb_feed_4_5_v2",
    headline: '=HYPERLINK("evil") টেস্ট শিরোনাম',
    renderedAssetR2Url: "https://r2.newspulse.dev/renders/bkash-2.jpg",
    livePostUrl: "https://facebook.com/demo2",
    publishedAtBst: "2026-12-20 22:30 BST",
    reach24h: 35000,
    impressions48h: 40000,
    engagement48h: 2100,
    verifiedHash: "9876543210abcdef123456",
  },
];

describe("PoP Reports KPI Math, UTF-8 BOM CSV, and HarfBuzz PDF HTML", () => {
  it("computes accurate fulfillment %, reach, impressions, effective CPM (BDT), and SoV %", () => {
    const kpis = computePopKpis({
      rows: SAMPLE_ROWS,
      contractedPosts: 10,
      contractedValueBdt: 150000,
      totalOrgDeliveries: 4,
    });

    expect(kpis.totalDelivered).toBe(2);
    expect(kpis.fulfillmentPct).toBe(20);
    expect(kpis.totalReach24h).toBe(80000);
    expect(kpis.totalImpressions48h).toBe(100000);
    expect(kpis.totalEngagements48h).toBe(5300);
    expect(kpis.effectiveCpmBdt).toBe(1500);
    expect(kpis.sovAchievedPct).toBe(50);
  });

  it("emits UTF-8 BOM CSV with intact Bangla headlines and formula-injection escaping", () => {
    const csv = buildPopCsv(SAMPLE_ROWS);
    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    expect(csv).toContain("নীতি সুদহার ৫০ বিপিএস বাড়িয়ে ১০% করল বাংলাদেশ ব্যাংক");
    // Formula injection starting with '=' is safely prefixed with "'"
    expect(csv).toContain("'=HYPERLINK");
  });

  it("builds multi-page A4 landscape HTML with letter-spacing: 0 Bangla shaping for Playwright PDF", () => {
    const kpis = computePopKpis({
      rows: SAMPLE_ROWS,
      contractedPosts: 10,
      contractedValueBdt: 150000,
      totalOrgDeliveries: 2,
    });
    const html = buildPopReportHtml({
      clientName: "bKash",
      campaignPeriodBst: "01 Dec – 20 Dec 2026",
      kpis,
      rows: SAMPLE_ROWS,
    });

    expect(html).toContain("size: A4 landscape");
    expect(html).toContain("letter-spacing: 0");
    expect(html).toContain("Hind Siliguri");
    expect(html).toContain("নীতি সুদহার ৫০ বিপিএস বাড়িয়ে ১০% করল বাংলাদেশ ব্যাংক");
    expect(html).toContain("Visual Proof Ledger — Page 1 of 1");
  });
});
