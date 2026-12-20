import fs from "node:fs";
import path from "node:path";
import { ChromiumBrowserPool, buildLocalFontsCss, fitTextInPage } from "../dist/index.js";
import {
  businessPulseBdTokens,
  renderFbBreaking1x1Html,
  renderFbFeed4x5Html,
  renderLiEditorialPaper4x5Html,
  renderLiPdfDeckSlides,
} from "../../../packages/design-tokens/dist/index.js";

const OUT_DIR = process.env["PROOF_OUT_DIR"] ?? "/tmp/p17-proofs";
const LOCAL_FONTS_CSS = buildLocalFontsCss({
  fontsDir: process.env["NEWSPULSE_FONTS_DIR"] ?? "/usr/local/share/fonts/newspulse",
});

// Clean offline editorial architectural artwork (zero external/copyrighted photos)
const EDITORIAL_PHOTO_URI = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="840" viewBox="0 0 1080 840">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#1E293B"/>
        <stop offset="55%" stop-color="#334155"/>
        <stop offset="100%" stop-color="#0F172A"/>
      </linearGradient>
      <linearGradient id="warm" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#D97706" stop-opacity="0.34"/>
        <stop offset="100%" stop-color="#0EA5E9" stop-opacity="0.1"/>
      </linearGradient>
    </defs>
    <rect width="1080" height="840" fill="url(#sky)"/>
    <rect width="1080" height="840" fill="url(#warm)"/>
    <g fill="#0B1120" opacity="0.92">
      <rect x="64" y="320" width="128" height="520"/>
      <rect x="216" y="190" width="154" height="650"/>
      <rect x="398" y="120" width="190" height="720"/>
      <rect x="616" y="250" width="136" height="590"/>
      <rect x="780" y="170" width="150" height="670"/>
      <rect x="952" y="310" width="110" height="530"/>
    </g>
    <polyline points="0,580 180,530 350,550 510,435 690,390 860,305 1080,255" fill="none" stroke="#F59E0B" stroke-width="6"/>
    <circle cx="860" cy="305" r="9" fill="#FFFFFF"/>
  </svg>`,
)}`;

// Daylight financial desk chart illustration for LinkedIn framed inset
const LI_INSET_CHART_URI = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="360" viewBox="0 0 600 360">
    <rect width="600" height="360" fill="#EFECE4"/>
    <g stroke="#0F172A" stroke-opacity="0.1" stroke-width="1">
      <line x1="40" y1="80" x2="560" y2="80"/>
      <line x1="40" y1="150" x2="560" y2="150"/>
      <line x1="40" y1="220" x2="560" y2="220"/>
      <line x1="40" y1="290" x2="560" y2="290"/>
    </g>
    <rect x="76" y="232" width="48" height="58" fill="#64748B"/>
    <rect x="156" y="210" width="48" height="80" fill="#64748B"/>
    <rect x="236" y="196" width="48" height="94" fill="#475569"/>
    <rect x="316" y="168" width="48" height="122" fill="#334155"/>
    <rect x="396" y="138" width="48" height="152" fill="#0F172A"/>
    <rect x="476" y="96" width="48" height="194" fill="#9A3412"/>
    <text x="40" y="48" fill="#0F172A" font-family="Arial,sans-serif" font-size="18" font-weight="700">POLICY RATE CORRIDOR (%)</text>
    <text x="476" y="84" fill="#9A3412" font-family="Arial,sans-serif" font-size="15" font-weight="700">+50 bps</text>
  </svg>`,
)}`;

const SPONSOR_LOGO_DARK_URI = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="44" viewBox="0 0 160 44">
    <path d="M8 22 L22 9 L32 22 L22 35 Z" fill="#E2136E"/>
    <text x="42" y="30" fill="#F8FAFC" font-family="Arial,sans-serif" font-size="25" font-weight="800" letter-spacing="-0.5">bKash</text>
  </svg>`,
)}`;

const SPONSOR_LOGO_LIGHT_URI = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="44" viewBox="0 0 160 44">
    <path d="M8 22 L22 9 L32 22 L22 35 Z" fill="#E2136E"/>
    <text x="42" y="30" fill="#0F172A" font-family="Arial,sans-serif" font-size="25" font-weight="800" letter-spacing="-0.5">bKash</text>
  </svg>`,
)}`;

const SPONSOR_LOGO_MONO_URI = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="44" viewBox="0 0 160 44">
    <path d="M8 22 L22 9 L32 22 L22 35 Z" fill="#475569"/>
    <text x="42" y="30" fill="#334155" font-family="Arial,sans-serif" font-size="25" font-weight="800" letter-spacing="-0.5">bKash</text>
  </svg>`,
)}`;

const BN_EDITORIAL = {
  language: "BN",
  category: "Economy",
  kicker: "অর্থনীতি",
  headline: "বাংলাদেশ ব্যাংকের নতুন নীতিমালায় রপ্তানি প্রবৃদ্ধি ১২% বেড়েছে",
  highlight_token: "১২% বৃদ্ধি",
  executive_bullets: [
    "গত প্রান্তিকে রপ্তানি আয় রেকর্ড উচ্চতায় পৌঁছেছে",
    "প্রবাসী আয়ে স্থিতিশীল প্রবৃদ্ধি বজায় রয়েছে",
    "বৈদেশিক মুদ্রার রিজার্ভ চাপ অনেকটাই কমেছে",
  ],
  source_credit: "Bangladesh Bank",
  published_timestamp_bst: "2026-12-20T17:45:00+06:00",
  caption_text: "বিস্তারিত তথ্য ও বিশ্লেষণ দেখুন আমাদের পরবর্তী প্রতিবেদনে।",
  hashtags: ["#Bangladesh", "#Economy"],
};

const EN_EDITORIAL = {
  language: "EN",
  category: "Monetary Policy",
  kicker: "Rates",
  headline: "Central bank lifts benchmark policy rate to anchor core inflation",
  highlight_token: "+50 bps",
  executive_bullets: [
    "Tighter liquidity conditions aim to curb headline CPI before fiscal year-end.",
    "Export financing windows remain insulated for priority manufacturing sectors.",
    "Interbank call money yields rose 42 bps immediately after the announcement.",
  ],
  source_credit: "Bangladesh Bank",
  published_timestamp_bst: "2026-12-20T17:45:00+06:00",
  carousel_slides: [
    {
      index: 1,
      title: "Inflation Trajectory",
      body: "Core non-food inflation eased modestly while food supply pressures persist across wholesale markets.",
    },
    {
      index: 2,
      title: "Bank Liquidity",
      body: "Short-term treasury bill yields adjusted immediately following the 50 bps policy rate hike.",
    },
  ],
  caption_text: "Read our weekly executive briefing for complete macroeconomic context.",
  hashtags: ["#MonetaryPolicy", "#Bangladesh"],
};

const PHOTO_ASSET = {
  asset_url: EDITORIAL_PHOTO_URI,
  focal_point: { x: 0.5, y: 0.35 },
  asset_license_tier: "OWNED_ORIGINAL",
  alt_text: "Abstract Dhaka financial skyline",
};

const LI_CHART_ASSET = {
  asset_url: LI_INSET_CHART_URI,
  focal_point: { x: 0.5, y: 0.5 },
  asset_license_tier: "OWNED_ORIGINAL",
  alt_text: "Policy rate corridor chart",
};

const CREATIVE_KIT = {
  id: "a5000000-0000-4000-8000-000000000001",
  advertiser_id: "a4000000-0000-4000-8000-000000000001",
  lockup_label: "PRESENTED BY",
  logo_on_dark_svg_url: SPONSOR_LOGO_DARK_URI,
  logo_on_light_svg_url: SPONSOR_LOGO_LIGHT_URI,
  logo_mono_svg_url: SPONSOR_LOGO_MONO_URI,
  brand_accent_hex: "#E2136E",
  surface_tint_hex: "#1F0814",
  max_logo_height_px: 44,
  clearspace_px: 14,
};

const ACTIVE_AD = {
  active: true,
  flight_id: "a7000000-0000-4000-8000-000000000001",
  creative_kit_id: CREATIVE_KIT.id,
  inventory_format: "FOOTER_LOCKUP",
  slot_height_px: 112,
  lockup_label: "PRESENTED BY",
  resolved_logo_svg_url: SPONSOR_LOGO_DARK_URI,
  brand_accent_hex: "#E2136E",
  surface_tint_hex: "#1F0814",
  max_logo_height_px: 44,
  clearspace_px: 14,
};

async function renderAndAssert(pool, spec) {
  const t0 = performance.now();
  await pool.withContext(async ({ page }) => {
    await page.setViewportSize({ width: spec.width, height: spec.height });
    await page.setContent(spec.html, { waitUntil: "domcontentloaded" });
    const fitResult = await fitTextInPage(page);

    const domCheck = await page.evaluate(`(() => {
      const shell = document.querySelector('.card-shell');
      const stage = document.querySelector('.editorial-stage');
      const adTrack = document.querySelector('.pr-ad-track');
      const headline = document.querySelector('#headline');
      const sponsorImg = document.querySelector('img[data-sponsor-variant]');
      const shellRect = shell.getBoundingClientRect();
      const stageRect = stage.getBoundingClientRect();
      const adRect = adTrack.getBoundingClientRect();
      const adActive = shell.getAttribute('data-ad-active') === 'true';
      const computedHeadline = headline ? getComputedStyle(headline) : null;
      return {
        adActive,
        shellH: Math.round(shellRect.height),
        stageBottom: Math.round(stageRect.bottom),
        adTop: Math.round(adRect.top),
        adHeight: Math.round(adRect.height),
        headlineFontPx: computedHeadline ? Number.parseFloat(computedHeadline.fontSize) : null,
        headlineLs: computedHeadline ? computedHeadline.letterSpacing : null,
        sponsorVariant: sponsorImg ? sponsorImg.getAttribute('data-sponsor-variant') : null,
        sponsorSurfaceMode: sponsorImg ? sponsorImg.getAttribute('data-surface-mode') : null,
      };
    })()`);

    if (domCheck.shellH !== spec.height) {
      throw new Error(`${spec.fileName}: shell height ${domCheck.shellH} !== ${spec.height}`);
    }
    if (spec.expectAdHeightPx === 0 && (domCheck.adActive || domCheck.adHeight !== 0)) {
      throw new Error(
        `${spec.fileName}: expected collapsed ad track (0px), got active=${domCheck.adActive} h=${domCheck.adHeight}`,
      );
    }
    if (spec.expectAdHeightPx > 0) {
      if (!domCheck.adActive || domCheck.adHeight !== spec.expectAdHeightPx) {
        throw new Error(
          `${spec.fileName}: expected ad height ${spec.expectAdHeightPx}px, got ${domCheck.adHeight}px`,
        );
      }
      if (domCheck.stageBottom > domCheck.adTop + 0.5) {
        throw new Error(
          `${spec.fileName}: CSS Grid overlap detected! stageBottom=${domCheck.stageBottom} > adTop=${domCheck.adTop}`,
        );
      }
    }
    if (spec.expectMinHeadlinePx && domCheck.headlineFontPx !== null) {
      if (domCheck.headlineFontPx < spec.expectMinHeadlinePx) {
        throw new Error(
          `${spec.fileName}: headline font ${domCheck.headlineFontPx}px < floor ${spec.expectMinHeadlinePx}px`,
        );
      }
    }
    if (spec.expectSponsorVariant && domCheck.sponsorVariant !== spec.expectSponsorVariant) {
      throw new Error(
        `${spec.fileName}: expected sponsor variant ${spec.expectSponsorVariant}, got ${domCheck.sponsorVariant}`,
      );
    }
    if (
      spec.expectBanglaLsZero &&
      domCheck.headlineLs !== "0px" &&
      domCheck.headlineLs !== "normal"
    ) {
      throw new Error(
        `${spec.fileName}: expected Bangla letter-spacing 0px, got ${domCheck.headlineLs}`,
      );
    }

    await page.screenshot({
      path: path.join(OUT_DIR, spec.fileName),
      type: "png",
      clip: { x: 0, y: 0, width: spec.width, height: spec.height },
    });

    const ms = Math.round(performance.now() - t0);
    process.stdout.write(
      `[PASS] ${spec.fileName} (${ms}ms, ${spec.width}x${spec.height}, adH=${domCheck.adHeight}px, font=${domCheck.headlineFontPx ?? "n/a"}px, sponsor=${domCheck.sponsorVariant ?? "none"}, fitItems=${fitResult.results.length})\n`,
    );
  });
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const pool = new ChromiumBrowserPool({
    maxConcurrentRenders: 2,
    noSandbox: true,
    defaultViewport: { width: 1200, height: 1500 },
  });

  try {
    await renderAndAssert(pool, {
      fileName: "fb-feed-sponsor-off.png",
      width: 1080,
      height: 1350,
      expectAdHeightPx: 0,
      expectMinHeadlinePx: 44,
      expectBanglaLsZero: true,
      html: renderFbFeed4x5Html({
        tokens: businessPulseBdTokens,
        localFontsCss: LOCAL_FONTS_CSS,
        brandWordmark: "Business Pulse BD",
        editorial: BN_EDITORIAL,
        visualAsset: PHOTO_ASSET,
        adDecision: { active: false, reason: "NO_ELIGIBLE_FLIGHT" },
        variant: "MARKET_UPDATE",
      }),
    });

    await renderAndAssert(pool, {
      fileName: "fb-feed-sponsor-on.png",
      width: 1080,
      height: 1350,
      expectAdHeightPx: 112,
      expectMinHeadlinePx: 44,
      expectBanglaLsZero: true,
      expectSponsorVariant: "logo_on_dark_svg",
      html: renderFbFeed4x5Html({
        tokens: businessPulseBdTokens,
        localFontsCss: LOCAL_FONTS_CSS,
        brandWordmark: "Business Pulse BD",
        editorial: BN_EDITORIAL,
        visualAsset: PHOTO_ASSET,
        adDecision: ACTIVE_AD,
        variant: "EXPLAINER",
        sponsorLockupRole: "SUPPORTED_BY",
      }),
    });

    await renderAndAssert(pool, {
      fileName: "fb-breaking-sponsor-off.png",
      width: 1080,
      height: 1080,
      expectAdHeightPx: 0,
      expectMinHeadlinePx: 44,
      expectBanglaLsZero: true,
      html: renderFbBreaking1x1Html({
        tokens: businessPulseBdTokens,
        localFontsCss: LOCAL_FONTS_CSS,
        brandWordmark: "Business Pulse BD",
        editorial: BN_EDITORIAL,
        visualAsset: PHOTO_ASSET,
        adDecision: { active: false, reason: "TRAGEDY_AD_BLOCKED" },
      }),
    });

    await renderAndAssert(pool, {
      fileName: "fb-breaking-sponsor-on.png",
      width: 1080,
      height: 1080,
      expectAdHeightPx: 112,
      expectMinHeadlinePx: 44,
      expectBanglaLsZero: true,
      expectSponsorVariant: "logo_on_dark_svg",
      html: renderFbBreaking1x1Html({
        tokens: businessPulseBdTokens,
        localFontsCss: LOCAL_FONTS_CSS,
        brandWordmark: "Business Pulse BD",
        editorial: BN_EDITORIAL,
        visualAsset: PHOTO_ASSET,
        adDecision: ACTIVE_AD,
        sponsorLockupRole: "PRESENTED_BY",
      }),
    });

    await renderAndAssert(pool, {
      fileName: "li-paper-header-pill.png",
      width: 1200,
      height: 1500,
      expectAdHeightPx: 0,
      expectSponsorVariant: "logo_on_light_svg",
      html: renderLiEditorialPaper4x5Html({
        tokens: businessPulseBdTokens,
        localFontsCss: LOCAL_FONTS_CSS,
        brandWordmark: "Business Pulse BD",
        editorial: EN_EDITORIAL,
        visualAsset: LI_CHART_ASSET,
        adDecision: ACTIVE_AD,
        creativeKit: CREATIVE_KIT,
        sponsorPlacement: "HEADER_PILL",
      }),
    });

    await renderAndAssert(pool, {
      fileName: "li-paper-footer-lockup.png",
      width: 1200,
      height: 1500,
      expectAdHeightPx: 92,
      expectSponsorVariant: "logo_on_light_svg",
      html: renderLiEditorialPaper4x5Html({
        tokens: businessPulseBdTokens,
        localFontsCss: LOCAL_FONTS_CSS,
        brandWordmark: "Business Pulse BD",
        editorial: EN_EDITORIAL,
        visualAsset: LI_CHART_ASSET,
        adDecision: ACTIVE_AD,
        creativeKit: CREATIVE_KIT,
        sponsorPlacement: "FOOTER_LOCKUP",
      }),
    });

    await renderAndAssert(pool, {
      fileName: "li-paper-no-sponsor.png",
      width: 1200,
      height: 1500,
      expectAdHeightPx: 0,
      html: renderLiEditorialPaper4x5Html({
        tokens: businessPulseBdTokens,
        localFontsCss: LOCAL_FONTS_CSS,
        brandWordmark: "Business Pulse BD",
        editorial: EN_EDITORIAL,
        visualAsset: LI_CHART_ASSET,
        adDecision: { active: false, reason: "NO_ELIGIBLE_FLIGHT" },
      }),
    });

    const pdfSlides = renderLiPdfDeckSlides({
      tokens: businessPulseBdTokens,
      localFontsCss: LOCAL_FONTS_CSS,
      brandWordmark: "Business Pulse BD",
      editorial: EN_EDITORIAL,
      visualAsset: LI_CHART_ASSET,
      adDecision: ACTIVE_AD,
      creativeKit: CREATIVE_KIT,
      sponsorPlacement: "HEADER_PILL",
    });
    await renderAndAssert(pool, {
      fileName: "li-pdf-slide-2.png",
      width: 1200,
      height: 1500,
      expectAdHeightPx: 0,
      expectSponsorVariant: "logo_on_light_svg",
      html: pdfSlides[1].html,
    });

    process.stdout.write(`\n[render-p17-proofs] ALL 8 PROOFS PASSED -> ${OUT_DIR}\n`);
  } finally {
    await pool.close();
  }
}

main().catch((err) => {
  console.error("[render-p17-proofs] FAILED:", err);
  process.exit(1);
});
