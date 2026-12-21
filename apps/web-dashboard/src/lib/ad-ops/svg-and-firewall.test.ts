import { applyCompetitorFirewall, type AdFlightCandidate } from "@newspulse/ad-decision-engine";
import { describe, expect, it } from "vitest";
import { validateAndSanitizeSvg } from "./svg-validator";

describe("PR Ad-Ops SVG Security Validator & Competitor Firewall", () => {
  it("accepts clean SVG with valid viewBox and WCAG >= 4.5:1 lockup colors", () => {
    const clean = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 60"><!-- logo --><path d="M0 0h200v60H0z"/></svg>`;
    const res = validateAndSanitizeSvg({ svgContent: clean });
    expect(res.ok).toBe(true);
    expect(res.rejectedSecurity).toBe(false);
    expect(res.viewBox).toBe("0 0 200 60");
    expect(res.aspectRatio).toBeCloseTo(3.333, 2);
    expect(res.wcagVerified).toBe(true);
    expect(res.sanitizedSvg).not.toContain("<!-- logo -->");
  });

  it("rejects SVGs with <script>, onload handlers, or external <image> SSRF refs", () => {
    expect(
      validateAndSanitizeSvg({
        svgContent: `<svg viewBox="0 0 100 40"><script>alert(1)</script></svg>`,
      }).rejectedSecurity,
    ).toBe(true);

    expect(
      validateAndSanitizeSvg({
        svgContent: `<svg viewBox="0 0 100 40" onload="evil()"><rect width="10" height="10"/></svg>`,
      }).rejectedSecurity,
    ).toBe(true);

    expect(
      validateAndSanitizeSvg({
        svgContent: `<svg viewBox="0 0 100 40"><image href="https://evil.example/ssrf.png"/></svg>`,
      }).rejectedSecurity,
    ).toBe(true);

    // SEC-03 regression cases: unquoted SSRF, protocol-relative, CSS url(), XXE, data:text/html, active tags
    const bypassVectors = [
      `<svg viewBox="0 0 100 40"><image href=http://169.254.169.254/latest/meta-data/></svg>`,
      `<svg viewBox="0 0 100 40"><image href="//169.254.169.254/meta"/></svg>`,
      `<svg viewBox="0 0 100 40"><rect style="fill:url(http://evil.example/x.svg)"/></svg>`,
      `<!DOCTYPE svg [<!ENTITY xxe SYSTEM "file:///etc/passwd">]><svg viewBox="0 0 100 40"><text>&xxe;</text></svg>`,
      `<svg viewBox="0 0 100 40"><a href="data:text/html,<script>alert(1)</script>">x</a></svg>`,
      `<svg viewBox="0 0 100 40"><feImage href="https://evil.example/a.png"/></svg>`,
      `<svg viewBox="0 0 100 40"><animate attributeName="href" values="javascript:alert(1)"/></svg>`,
      `<svg viewBox="0 0 100 40"><style>@import url(https://evil.example/a.css);</style></svg>`,
    ];
    for (const payload of bypassVectors) {
      const res = validateAndSanitizeSvg({ svgContent: payload });
      expect(res.rejectedSecurity, `Expected bypass blocked: ${payload}`).toBe(true);
      expect(res.sanitizedSvg).toBeNull();
    }
  });

  it("rejects SVGs missing viewBox or failing dark/light WCAG AA contrast", () => {
    expect(validateAndSanitizeSvg({ svgContent: `<svg><path d="M0 0"/></svg>` }).ok).toBe(false);
    const lowContrast = validateAndSanitizeSvg({
      svgContent: `<svg viewBox="0 0 100 40"><rect width="10" height="10"/></svg>`,
      lockupOnDarkHex: "#15181E",
    });
    expect(lowContrast.ok).toBe(false);
    expect(lowContrast.wcagVerified).toBe(false);
  });

  it("matches Bangla possessive suffixes accurately via @newspulse/ad-decision-engine firewall", () => {
    const bkashFlight: AdFlightCandidate = {
      id: "flight-bkash",
      campaign_id: "camp-1",
      creative_kit_id: "kit-1",
      advertiser: {
        id: "adv-bkash",
        client_name: "bKash",
        competitor_block_keywords: ["Nagad", "Rocket"],
        competitor_block_keywords_bn: ["নগদ", "রকেট"],
        active_status: true,
      },
      creative_kit: {
        id: "kit-1",
        advertiser_id: "adv-bkash",
        logo_on_dark_svg_url: "https://cdn.newspulse.dev/dark.svg",
        logo_on_light_svg_url: "https://cdn.newspulse.dev/light.svg",
        logo_mono_svg_url: "https://cdn.newspulse.dev/mono.svg",
        brand_accent_hex: "#E2136E",
        surface_tint_hex: "#181C24",
        lockup_label_en: "PRESENTED BY",
        lockup_label_bn: "পরিবেশনায়",
        clearspace_px: 16,
        max_logo_height_px: 44,
      },
      inventory_format: "FOOTER_RIBBON",
      target_brand_ids: [],
      target_platforms: [],
      included_categories: ["ALL"],
      excluded_categories: [],
      priority_tier: 2,
      sov_weight: 100,
      start_at_bst: "2026-01-01T00:00:00+06:00",
      end_at_bst: "2027-01-01T00:00:00+06:00",
      daily_post_cap: null,
      today_delivered_count: 0,
      total_post_cap: null,
      delivered_posts: 0,
      delivered_last_7d: 0,
      last_served_at: null,
      status: "ACTIVE",
    };

    const res = applyCompetitorFirewall([bkashFlight], {
      canonical_headline: "নগদের নতুন অফার ও রকেটের ক্যাশআউট চার্জ",
    });
    expect(res.eligibleFlights).toHaveLength(0);
    expect(res.blockedFlights).toHaveLength(1);
    expect(res.blockedFlights[0]?.advertiserName).toBe("bKash");
  });
});
