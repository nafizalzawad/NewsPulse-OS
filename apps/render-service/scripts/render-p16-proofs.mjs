import fs from "node:fs";
import path from "node:path";
import { ChromiumBrowserPool, buildLocalFontsCss, fitTextInPage } from "../dist/index.js";
import {
  businessPulseBdTokens,
  renderIgCarousel4x5Slides,
  renderIgMagazine4x5Html,
} from "../../../packages/design-tokens/dist/index.js";

const OUT_DIR = process.env["PROOF_OUT_DIR"] ?? "/tmp/p16-proofs";
const LOCAL_FONTS_CSS = buildLocalFontsCss({
  fontsDir: process.env["NEWSPULSE_FONTS_DIR"] ?? "/usr/local/share/fonts/newspulse",
});

// Clean offline editorial architectural SVG illustration (zero external/copyrighted photos)
const EDITORIAL_PHOTO_SVG_URI = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="840" viewBox="0 0 1080 840">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#1E293B"/>
        <stop offset="55%" stop-color="#334155"/>
        <stop offset="100%" stop-color="#0F172A"/>
      </linearGradient>
      <linearGradient id="glow" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#D97706" stop-opacity="0.32"/>
        <stop offset="100%" stop-color="#0EA5E9" stop-opacity="0.06"/>
      </linearGradient>
    </defs>
    <rect width="1080" height="840" fill="url(#sky)"/>
    <rect width="1080" height="840" fill="url(#glow)"/>
    <g fill="#0B1120" opacity="0.9">
      <rect x="80" y="340" width="120" height="500"/>
      <rect x="220" y="210" width="150" height="630"/>
      <rect x="400" y="130" width="180" height="710"/>
      <rect x="610" y="260" width="130" height="580"/>
      <rect x="765" y="190" width="145" height="650"/>
      <rect x="930" y="320" width="110" height="520"/>
    </g>
    <g fill="#FBBF24" opacity="0.28">
      <rect x="424" y="170" width="24" height="6"/><rect x="462" y="170" width="24" height="6"/>
      <rect x="424" y="205" width="24" height="6"/><rect x="500" y="205" width="24" height="6"/>
      <rect x="242" y="250" width="22" height="6"/><rect x="280" y="290" width="22" height="6"/>
      <rect x="788" y="230" width="26" height="6"/><rect x="828" y="265" width="26" height="6"/>
    </g>
    <polyline points="0,560 180,520 340,545 500,455 680,410 860,335 1080,290" fill="none" stroke="#D97706" stroke-width="5" opacity="0.85"/>
    <circle cx="860" cy="335" r="8" fill="#F8FAFC"/>
  </svg>`,
)}`;

const SPONSOR_LOGO_DARK_URI = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="46" viewBox="0 0 160 46">
    <path d="M8 23 L22 10 L32 23 L22 36 Z" fill="#E2136E"/>
    <text x="42" y="31" fill="#F8FAFC" font-family="Arial,sans-serif" font-size="26" font-weight="800" letter-spacing="-0.5">bKash</text>
  </svg>`,
)}`;

const OUTRO_ARTWORK_URI = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="952" height="420" viewBox="0 0 952 420">
    <rect width="952" height="420" rx="8" fill="#2A0B1C"/>
    <circle cx="760" cy="210" r="170" fill="#E2136E" opacity="0.18"/>
    <rect x="64" y="88" width="380" height="244" rx="16" fill="#13050D" stroke="#E2136E" stroke-width="2" stroke-opacity="0.6"/>
    <text x="96" y="160" fill="#F8FAFC" font-family="Arial,sans-serif" font-size="22" font-weight="700">DIGITAL PAYMENTS</text>
    <text x="96" y="232" fill="#E2136E" font-family="Arial,sans-serif" font-size="56" font-weight="800">24/7</text>
    <text x="96" y="286" fill="rgba(248,250,252,0.72)" font-family="Arial,sans-serif" font-size="18">INSTANT · SECURE · VERIFIED</text>
  </svg>`,
)}`;

const EDITORIAL = {
  language: "BN",
  category: "Economy",
  kicker: "অর্থনীতি",
  headline: "বাংলাদেশ ব্যাংকের নতুন নীতিমালায় রপ্তানি প্রবৃদ্ধি ১২% বেড়েছে",
  highlight_token: "১২% বৃদ্ধি",
  executive_bullets: [
    "গত প্রান্তিকে রপ্তানি আয় রেকর্ড উচ্চতায় পৌঁছেছে",
    "ব্যাংকিং চ্যানেলে প্রবাসী আয় দ্রুত বৃদ্ধি পেয়েছে",
    "বৈদেশিক মুদ্রার রিজার্ভ চাপ অনেকটাই কমেছে",
  ],
  source_credit: "Bangladesh Bank",
  published_timestamp_bst: "2026-12-20T17:45:00+06:00",
  carousel_slides: [
    {
      index: 1,
      title: "রপ্তানি সূচক",
      body: "তৈরি পোশাক ও প্রযুক্তি খাতে উল্লেখযোগ্য প্রবৃদ্ধি রেকর্ড করা হয়েছে।",
    },
    {
      index: 2,
      title: "রেমিট্যান্স প্রবাহ",
      body: "ব্যাংকিং চ্যানেলে প্রবাসী আয় গত বছরের তুলনায় দ্রুত বৃদ্ধি পেয়েছে।",
    },
    {
      index: 3,
      title: "রিজার্ভ পরিস্থিতি",
      body: "আমদানি দায় পরিশোধের পরও বৈদেশিক মুদ্রার রিজার্ভ স্থিতিশীল রয়েছে।",
    },
  ],
  caption_text: "বিস্তারিত তথ্য ও বিশ্লেষণ দেখুন আমাদের পরবর্তী প্রতিবেদনে।",
  hashtags: ["#Bangladesh", "#Economy"],
};

const VISUAL_ASSET = {
  asset_url: EDITORIAL_PHOTO_SVG_URI,
  focal_point: { x: 0.5, y: 0.4 },
  asset_license_tier: "OWNED_ORIGINAL",
  alt_text: "Abstract Dhaka financial skyline editorial artwork",
};

const FOOTER_AD = {
  active: true,
  flight_id: "a7000000-0000-4000-8000-000000000001",
  creative_kit_id: "a5000000-0000-4000-8000-000000000001",
  inventory_format: "FOOTER_LOCKUP",
  slot_height_px: 116,
  lockup_label: "PRESENTED BY",
  resolved_logo_svg_url: SPONSOR_LOGO_DARK_URI,
  brand_accent_hex: "#E2136E",
  surface_tint_hex: "#1F0814",
  max_logo_height_px: 46,
  clearspace_px: 16,
};

async function renderHtml(pool, fileName, html) {
  const t0 = performance.now();
  await pool.withContext(async ({ page }) => {
    await page.setContent(html, { waitUntil: "domcontentloaded" });
    await fitTextInPage(page);
    await page.screenshot({
      path: path.join(OUT_DIR, fileName),
      type: "png",
      clip: { x: 0, y: 0, width: 1080, height: 1350 },
    });
  });
  const ms = Math.round(performance.now() - t0);
  if (ms >= 2500) {
    throw new Error(`Render ${fileName} exceeded 2.5s budget: ${ms}ms`);
  }
  process.stdout.write(`[RENDERED] ${fileName} (${ms}ms)\n`);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const pool = new ChromiumBrowserPool({
    maxConcurrentRenders: 2,
    noSandbox: true,
    defaultViewport: { width: 1080, height: 1350 },
  });

  try {
    await renderHtml(
      pool,
      "ig-mag-sponsor-off.png",
      renderIgMagazine4x5Html({
        tokens: businessPulseBdTokens,
        localFontsCss: LOCAL_FONTS_CSS,
        brandWordmark: "Business Pulse BD",
        editorial: EDITORIAL,
        visualAsset: VISUAL_ASSET,
        adDecision: { active: false, reason: "NO_ELIGIBLE_FLIGHT" },
      }),
    );

    await renderHtml(
      pool,
      "ig-mag-sponsor-on.png",
      renderIgMagazine4x5Html({
        tokens: businessPulseBdTokens,
        localFontsCss: LOCAL_FONTS_CSS,
        brandWordmark: "Business Pulse BD",
        editorial: EDITORIAL,
        visualAsset: VISUAL_ASSET,
        adDecision: FOOTER_AD,
      }),
    );

    await renderHtml(
      pool,
      "ig-mag-typographic.png",
      renderIgMagazine4x5Html({
        tokens: businessPulseBdTokens,
        localFontsCss: LOCAL_FONTS_CSS,
        brandWordmark: "Business Pulse BD",
        editorial: EDITORIAL,
        visualAsset: null,
        adDecision: { active: false, reason: "TRAGEDY_AD_BLOCKED" },
      }),
    );

    const slides = renderIgCarousel4x5Slides({
      tokens: businessPulseBdTokens,
      localFontsCss: LOCAL_FONTS_CSS,
      brandWordmark: "Business Pulse BD",
      editorial: EDITORIAL,
      visualAsset: VISUAL_ASSET,
      adDecision: { ...FOOTER_AD, inventory_format: "CAROUSEL_OUTRO" },
      outroCreative: {
        clientName: "bKash",
        tagline: "সহজ ও নিরাপদ ডিজিটাল লেনদেন",
        ctaLabel: "LEARN MORE",
        productArtworkUrl: OUTRO_ARTWORK_URI,
      },
    });
    for (const s of slides) {
      await renderHtml(pool, `ig-carousel-slide-${s.slideNumber}.png`, s.html);
    }
    process.stdout.write(
      `\n[render-p16-proofs] DONE — ${3 + slides.length} PNG proofs in ${OUT_DIR}\n`,
    );
  } finally {
    await pool.close();
  }
}

main().catch((err) => {
  console.error("[render-p16-proofs] FAILED:", err);
  process.exit(1);
});
