import fs from "node:fs";
import path from "node:path";
import { ChromiumBrowserPool, buildLocalFontsCss, fitTextInPage } from "../dist/index.js";
import {
  ADAPTER_REGISTRY,
  businessPulseBdTokens,
  getAdapterEntry,
} from "../../../packages/design-tokens/dist/index.js";

const OUT_DIR = process.env["PROOF_OUT_DIR"] ?? "/tmp/p18-proofs";
const LOCAL_FONTS_CSS = buildLocalFontsCss({
  fontsDir: process.env["NEWSPULSE_FONTS_DIR"] ?? "/usr/local/share/fonts/newspulse",
});

// Clean offline editorial artwork (zero copyrighted/external images)
const EDITORIAL_PHOTO_URI = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="960" viewBox="0 0 960 960">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#1E293B"/>
        <stop offset="55%" stop-color="#334155"/>
        <stop offset="100%" stop-color="#0F172A"/>
      </linearGradient>
      <linearGradient id="amber" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#D97706" stop-opacity="0.38"/>
        <stop offset="100%" stop-color="#0EA5E9" stop-opacity="0.1"/>
      </linearGradient>
    </defs>
    <rect width="960" height="960" fill="url(#sky)"/>
    <rect width="960" height="960" fill="url(#amber)"/>
    <g fill="#0B1120" opacity="0.92">
      <rect x="44" y="390" width="120" height="570"/>
      <rect x="196" y="250" width="144" height="710"/>
      <rect x="372" y="160" width="184" height="800"/>
      <rect x="590" y="300" width="140" height="660"/>
      <rect x="762" y="210" width="150" height="750"/>
    </g>
    <g fill="#FBBF24" opacity="0.32">
      <rect x="404" y="210" width="22" height="6"/><rect x="444" y="210" width="22" height="6"/>
      <rect x="404" y="250" width="22" height="6"/><rect x="488" y="250" width="22" height="6"/>
      <rect x="790" y="255" width="24" height="6"/><rect x="832" y="295" width="24" height="6"/>
    </g>
    <polyline points="0,660 160,600 320,625 480,505 640,445 800,340 960,295" fill="none" stroke="#F59E0B" stroke-width="6"/>
    <circle cx="800" cy="340" r="10" fill="#FFFFFF"/>
  </svg>`,
)}`;

const SPONSOR_LOGO_DARK_URI = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="44" viewBox="0 0 160 44">
    <path d="M8 22 L22 9 L32 22 L22 35 Z" fill="#E2136E"/>
    <text x="42" y="30" fill="#F8FAFC" font-family="Arial,sans-serif" font-size="25" font-weight="800" letter-spacing="-0.5">bKash</text>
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
    "বৈদেশিক মুদ্রার রিজার্ভ চাপ অনেকটাই কমে এসেছে",
  ],
  source_credit: "Bangladesh Bank",
  published_timestamp_bst: "2026-12-20T18:20:00+06:00",
  caption_text: "বিস্তারিত তথ্য ও বিশ্লেষণ দেখুন আমাদের পরবর্তী প্রতিবেদনে।",
  hashtags: ["#Bangladesh", "#Economy"],
};

const PHOTO_ASSET = {
  asset_url: EDITORIAL_PHOTO_URI,
  focal_point: { x: 0.5, y: 0.36 },
  asset_license_tier: "OWNED_ORIGINAL",
  alt_text: "Dhaka financial skyline editorial illustration",
};

const ACTIVE_AD = {
  active: true,
  flight_id: "a7000000-0000-4000-8000-000000000001",
  creative_kit_id: "a5000000-0000-4000-8000-000000000001",
  inventory_format: "FOOTER_LOCKUP",
  slot_height_px: 84,
  lockup_label: "PRESENTED BY",
  resolved_logo_svg_url: SPONSOR_LOGO_DARK_URI,
  brand_accent_hex: "#E2136E",
  surface_tint_hex: "#1F0814",
  max_logo_height_px: 40,
  clearspace_px: 12,
};

async function runProof(pool, spec) {
  const entry = getAdapterEntry(spec.adapterId);
  const { widthPx, heightPx } = entry.viewport;
  const html = entry.renderHtml({
    tokens: businessPulseBdTokens,
    localFontsCss: LOCAL_FONTS_CSS,
    brandWordmark: "Business Pulse BD",
    editorial: BN_EDITORIAL,
    visualAsset: PHOTO_ASSET,
    adDecision: spec.adDecision,
    ...(spec.debugSafeZones !== undefined ? { debugSafeZones: spec.debugSafeZones } : {}),
  });

  const t0 = performance.now();
  await pool.withContext(async ({ page }) => {
    await page.setViewportSize({ width: widthPx, height: heightPx });
    await page.setContent(html, { waitUntil: "domcontentloaded" });
    await fitTextInPage(page);

    if (spec.adapterId === "x_split_pane_16_9_v2") {
      const check = await page.evaluate(`(() => {
        const photoPane = document.querySelector('[data-x-pane="photo-right"]').getBoundingClientRect();
        const textNodes = Array.from(document.querySelectorAll('[data-x-text="true"], [data-ad-track="x-left"]'));
        const violations = [];
        for (const node of textNodes) {
          const r = node.getBoundingClientRect();
          if (r.right > 960.5) {
            violations.push({ className: node.className, right: r.right });
          }
        }
        const adTrack = document.querySelector('[data-ad-track="x-left"]');
        const adRect = adTrack ? adTrack.getBoundingClientRect() : null;
        return {
          photoLeft: Math.round(photoPane.left),
          photoWidth: Math.round(photoPane.width),
          adHeight: adRect ? Math.round(adRect.height) : 0,
          adRight: adRect ? Math.round(adRect.right) : 0,
          violations,
        };
      })()`);
      if (check.photoLeft !== 960 || check.photoWidth !== 640) {
        throw new Error(`${spec.fileName}: invalid split pane ${JSON.stringify(check)}`);
      }
      if (check.violations.length > 0) {
        throw new Error(
          `${spec.fileName}: text/ad overlapped right 40% photo pane: ${JSON.stringify(check.violations)}`,
        );
      }
      if (spec.expectAdHeightPx !== check.adHeight) {
        throw new Error(
          `${spec.fileName}: expected left ad height ${spec.expectAdHeightPx}, got ${check.adHeight}`,
        );
      }
    }

    if (spec.adapterId === "story_vertical_9_16_v2") {
      const check = await page.evaluate(`(() => {
        const els = Array.from(document.querySelectorAll('[data-story-safe-element="true"]'));
        const violations = [];
        for (const el of els) {
          const r = el.getBoundingClientRect();
          if (r.top < 249.5 || r.bottom > 1580.5) {
            violations.push({ className: el.className, top: r.top, bottom: r.bottom });
          }
        }
        const pill = document.querySelector('[data-ad-track="story-pill"]');
        const frame = document.querySelector('.story-editorial-frame').getBoundingClientRect();
        const pillRect = pill ? pill.getBoundingClientRect() : null;
        return {
          violations,
          frameTop: Math.round(frame.top),
          frameBottom: Math.round(frame.bottom),
          pillTop: pillRect ? Math.round(pillRect.top) : null,
          pillBottom: pillRect ? Math.round(pillRect.bottom) : null,
          pillHeight: pillRect ? Math.round(pillRect.height) : 0,
        };
      })()`);
      if (check.violations.length > 0) {
        throw new Error(
          `${spec.fileName}: element entered Stories dead zone (top 250 / bottom 340): ${JSON.stringify(check.violations)}`,
        );
      }
      if (spec.expectAdHeightPx > 0) {
        if (check.pillHeight !== spec.expectAdHeightPx) {
          throw new Error(
            `${spec.fileName}: pill height ${check.pillHeight} !== ${spec.expectAdHeightPx}`,
          );
        }
        if (check.pillBottom > 1560.5) {
          throw new Error(
            `${spec.fileName}: pill bottom ${check.pillBottom} > 1560 (bottom 360px)`,
          );
        }
        if (check.frameBottom > check.pillTop + 0.5) {
          throw new Error(
            `${spec.fileName}: frameBottom ${check.frameBottom} overlaps pillTop ${check.pillTop}`,
          );
        }
      }
    }

    if (spec.adapterId === "telegram_card_16_9_v2") {
      const check = await page.evaluate(`(() => {
        const stage = document.querySelector('.tg-stage');
        const adTrack = document.querySelector('.pr-ad-track').getBoundingClientRect();
        const stageRect = document.querySelector('.editorial-stage').getBoundingClientRect();
        return {
          headlineContrast: Number.parseFloat(stage.getAttribute('data-headline-contrast')),
          statContrast: Number.parseFloat(stage.getAttribute('data-stat-contrast')),
          adHeight: Math.round(adTrack.height),
          stageBottom: Math.round(stageRect.bottom),
          adTop: Math.round(adTrack.top),
        };
      })()`);
      if (check.headlineContrast < 7.0 || check.statContrast < 7.0) {
        throw new Error(`${spec.fileName}: contrast below AAA 7.0:1: ${JSON.stringify(check)}`);
      }
      if (check.adHeight !== spec.expectAdHeightPx) {
        throw new Error(
          `${spec.fileName}: ad height ${check.adHeight} !== ${spec.expectAdHeightPx}`,
        );
      }
      if (spec.expectAdHeightPx > 0 && check.stageBottom > check.adTop + 0.5) {
        throw new Error(`${spec.fileName}: stage overlaps telegram ad track`);
      }
    }

    await page.screenshot({
      path: path.join(OUT_DIR, spec.fileName),
      type: "png",
      clip: { x: 0, y: 0, width: widthPx, height: heightPx },
    });

    const ms = Math.round(performance.now() - t0);
    process.stdout.write(
      `[PASS] ${spec.fileName} (${ms}ms, ${widthPx}x${heightPx}, adH=${spec.expectAdHeightPx}px)\n`,
    );
  });
}

async function main() {
  const registeredCount = Object.keys(ADAPTER_REGISTRY).length;
  if (registeredCount !== 8) {
    throw new Error(`Expected 8 registered adapters in ADAPTER_REGISTRY, got ${registeredCount}`);
  }
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const pool = new ChromiumBrowserPool({
    maxConcurrentRenders: 2,
    noSandbox: true,
    defaultViewport: { width: 1600, height: 900 },
  });

  try {
    await runProof(pool, {
      adapterId: "x_split_pane_16_9_v2",
      fileName: "x-split-sponsor-off.png",
      adDecision: { active: false, reason: "NO_ELIGIBLE_FLIGHT" },
      expectAdHeightPx: 0,
    });
    await runProof(pool, {
      adapterId: "x_split_pane_16_9_v2",
      fileName: "x-split-sponsor-on.png",
      adDecision: ACTIVE_AD,
      expectAdHeightPx: 84,
    });
    await runProof(pool, {
      adapterId: "story_vertical_9_16_v2",
      fileName: "story-sponsor-off.png",
      adDecision: { active: false, reason: "TRAGEDY_AD_BLOCKED" },
      expectAdHeightPx: 0,
    });
    await runProof(pool, {
      adapterId: "story_vertical_9_16_v2",
      fileName: "story-sponsor-on.png",
      adDecision: ACTIVE_AD,
      expectAdHeightPx: 88,
    });
    await runProof(pool, {
      adapterId: "story_vertical_9_16_v2",
      fileName: "story-safe-zones-debug.png",
      adDecision: ACTIVE_AD,
      expectAdHeightPx: 88,
      debugSafeZones: true,
    });
    await runProof(pool, {
      adapterId: "telegram_card_16_9_v2",
      fileName: "telegram-sponsor-off.png",
      adDecision: { active: false, reason: "NO_ELIGIBLE_FLIGHT" },
      expectAdHeightPx: 0,
    });
    await runProof(pool, {
      adapterId: "telegram_card_16_9_v2",
      fileName: "telegram-sponsor-on.png",
      adDecision: { ...ACTIVE_AD, slot_height_px: 80 },
      expectAdHeightPx: 80,
    });

    process.stdout.write(
      `\n[render-p18-proofs] ALL 7 PROOFS + ${registeredCount}/8 REGISTRY PASSED -> ${OUT_DIR}\n`,
    );
  } finally {
    await pool.close();
  }
}

main().catch((err) => {
  console.error("[render-p18-proofs] FAILED:", err);
  process.exit(1);
});
