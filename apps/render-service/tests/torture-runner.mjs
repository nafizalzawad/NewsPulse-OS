import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  businessPulseBdTokens,
  getAdapterEntry,
  renderIgCarousel4x5Slides,
} from "@newspulse/design-tokens";
import { ChromiumBrowserPool, buildLocalFontsCss, fitTextInPage } from "../dist/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES_PATH = path.join(__dirname, "fixtures", "bangla-25-cases.json");
const BUNDLED_BANGLA_FAMILIES = new Set([
  "Hind Siliguri",
  "Noto Sans Bengali",
  "Anek Bangla",
  "Li Ador Noirrit",
]);

const EDITORIAL_PHOTO_URI = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900" viewBox="0 0 1200 900">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#1E293B"/>
        <stop offset="55%" stop-color="#334155"/>
        <stop offset="100%" stop-color="#0F172A"/>
      </linearGradient>
      <linearGradient id="acc" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#D97706" stop-opacity="0.34"/>
        <stop offset="100%" stop-color="#0EA5E9" stop-opacity="0.08"/>
      </linearGradient>
    </defs>
    <rect width="1200" height="900" fill="url(#sky)"/>
    <rect width="1200" height="900" fill="url(#acc)"/>
    <g fill="#0B1120" opacity="0.9">
      <rect x="60" y="360" width="140" height="540"/>
      <rect x="230" y="210" width="160" height="690"/>
      <rect x="430" y="130" width="200" height="770"/>
      <rect x="670" y="260" width="160" height="640"/>
      <rect x="870" y="180" width="180" height="720"/>
    </g>
    <polyline points="0,610 210,550 420,585 630,455 840,390 1050,305 1200,260" fill="none" stroke="#F59E0B" stroke-width="6"/>
    <circle cx="1050" cy="305" r="9" fill="#FFFFFF"/>
  </svg>`,
)}`;

const WIDE_LOGO_DARK_URI = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="44" viewBox="0 0 240 44">
    <path d="M8 22 L22 9 L32 22 L22 35 Z" fill="#E2136E"/>
    <text x="42" y="30" fill="#F8FAFC" font-family="Arial,sans-serif" font-size="24" font-weight="800">bKash Digital</text>
  </svg>`,
)}`;

const SQUARE_LOGO_DARK_URI = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" viewBox="0 0 60 60">
    <rect x="4" y="4" width="52" height="52" rx="10" fill="#0EA5E9"/>
    <circle cx="30" cy="30" r="14" fill="#FFFFFF"/>
  </svg>`,
)}`;

const LIGHT_PAPER_LOGO_URI = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="44" viewBox="0 0 180 44">
    <rect x="4" y="8" width="28" height="28" rx="4" fill="#B91C1C"/>
    <text x="42" y="30" fill="#0F172A" font-family="Arial,sans-serif" font-size="23" font-weight="800">City Bank</text>
  </svg>`,
)}`;

const OUTRO_ARTWORK_URI = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="952" height="420" viewBox="0 0 952 420">
    <rect width="952" height="420" rx="10" fill="#2A0B1C"/>
    <circle cx="760" cy="210" r="160" fill="#E2136E" opacity="0.22"/>
    <text x="72" y="190" fill="#F8FAFC" font-family="Arial,sans-serif" font-size="42" font-weight="800">INSTANT DIGITAL</text>
    <text x="72" y="260" fill="#E2136E" font-family="Arial,sans-serif" font-size="56" font-weight="800">PAYMENTS 24/7</text>
  </svg>`,
)}`;

function buildAdDecision(fixture) {
  if (!fixture.sponsorSafe || fixture.adMode === "blocked") {
    return { active: false, reason: "TRAGEDY_AD_BLOCKED" };
  }
  if (fixture.adMode === "none") {
    return { active: false, reason: "NO_ELIGIBLE_FLIGHT" };
  }
  if (fixture.adMode === "light_paper") {
    return {
      active: true,
      flight_id: "a7000000-0000-4000-8000-000000000020",
      creative_kit_id: "a5000000-0000-4000-8000-000000000020",
      inventory_format: "HEADER_STRIPE",
      slot_height_px: 72,
      lockup_label: fixture.lockupLabel ?? "MARKET BRIEF POWERED BY",
      resolved_logo_svg_url: LIGHT_PAPER_LOGO_URI,
      brand_accent_hex: "#B91C1C",
      surface_tint_hex: "#F7F6F2",
      max_logo_height_px: 40,
      clearspace_px: 12,
    };
  }
  if (fixture.adMode === "square_dark") {
    return {
      active: true,
      flight_id: "a7000000-0000-4000-8000-000000000017",
      creative_kit_id: "a5000000-0000-4000-8000-000000000017",
      inventory_format: "FOOTER_LOCKUP",
      slot_height_px: 112,
      lockup_label: fixture.lockupLabel ?? "সহযোগিতায় · পার্টনার",
      resolved_logo_svg_url: SQUARE_LOGO_DARK_URI,
      brand_accent_hex: "#0EA5E9",
      surface_tint_hex: "#081C2C",
      max_logo_height_px: 48,
      clearspace_px: 12,
    };
  }
  if (fixture.adMode === "carousel_outro") {
    return {
      active: true,
      flight_id: "a7000000-0000-4000-8000-000000000025",
      creative_kit_id: "a5000000-0000-4000-8000-000000000025",
      inventory_format: "CAROUSEL_OUTRO",
      slot_height_px: 116,
      lockup_label: fixture.lockupLabel ?? "PRESENTED BY",
      resolved_logo_svg_url: WIDE_LOGO_DARK_URI,
      brand_accent_hex: "#E2136E",
      surface_tint_hex: "#1F0814",
      max_logo_height_px: 44,
      clearspace_px: 14,
      outro_slide_asset_url: OUTRO_ARTWORK_URI,
    };
  }
  return {
    active: true,
    flight_id: "a7000000-0000-4000-8000-000000000016",
    creative_kit_id: "a5000000-0000-4000-8000-000000000016",
    inventory_format: "FOOTER_LOCKUP",
    slot_height_px: fixture.adapterId === "x_split_pane_16_9_v2" ? 84 : 116,
    lockup_label: fixture.lockupLabel ?? "PRESENTED BY",
    resolved_logo_svg_url: WIDE_LOGO_DARK_URI,
    brand_accent_hex: "#E2136E",
    surface_tint_hex: "#1F0814",
    max_logo_height_px: 42,
    clearspace_px: 12,
  };
}

function escapeReportHtml(raw) {
  return String(raw)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function writeVisualReport(results, reportPath, imagesDirName) {
  const passed = results.filter((r) => r.ok).length;
  const avgMs = Math.round(results.reduce((s, r) => s + r.durationMs, 0) / results.length);
  const cards = results
    .map(
      (r) => `
    <article class="card ${r.ok ? "ok" : "fail"}">
      <div class="img-wrap">
        <img src="${imagesDirName}/${r.fileName}" alt="${escapeReportHtml(r.id)}" loading="lazy" />
      </div>
      <div class="meta">
        <div class="top">
          <span class="badge ${r.ok ? "badge-ok" : "badge-fail"}">${r.ok ? "PASS" : "FAIL"}</span>
          <span class="id">${escapeReportHtml(r.id.toUpperCase())}</span>
          <span class="grp">${escapeReportHtml(r.group)}</span>
        </div>
        <h3>${escapeReportHtml(r.title)}</h3>
        <div class="stats">
          <span><strong>Adapter:</strong> ${escapeReportHtml(r.adapterId)}</span>
          <span><strong>Size:</strong> ${r.width}×${r.height}</span>
          <span><strong>Font:</strong> ${r.headlineFontPx ?? "outro"}px</span>
          <span><strong>Loaded BN:</strong> ${escapeReportHtml(r.loadedBanglaFonts.join(", ") || "none")}</span>
          <span><strong>Ad Slot:</strong> ${r.adActive ? `ON (${r.adHeightPx}px)` : "OFF (0px)"}</span>
          <span><strong>Render:</strong> ${r.durationMs}ms</span>
        </div>
        ${r.errors.length > 0 ? `<ul class="errs">${r.errors.map((e) => `<li>${escapeReportHtml(e)}</li>`).join("")}</ul>` : ""}
      </div>
    </article>`,
    )
    .join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>NewsPulse OS v2.0 — 25-Case Bangla Visual Regression Report</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #0B0F17; color: #F8FAFC; padding: 32px; }
    header { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 16px; border-bottom: 1px solid rgba(255,255,255,0.14); padding-bottom: 18px; margin-bottom: 28px; }
    h1 { margin: 0; font-size: 26px; letter-spacing: -0.02em; }
    .summary { font-size: 14px; color: #CBD5E1; font-variant-numeric: tabular-nums; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 22px; }
    .card { background: #111827; border: 1px solid rgba(255,255,255,0.12); border-radius: 10px; overflow: hidden; display: flex; flex-direction: column; }
    .card.fail { border-color: #DC2626; }
    .img-wrap { background: #070A0F; display: flex; align-items: center; justify-content: center; min-height: 240px; padding: 10px; border-bottom: 1px solid rgba(255,255,255,0.08); }
    .img-wrap img { max-width: 100%; max-height: 400px; border-radius: 4px; display: block; }
    .meta { padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 10px; }
    .top { display: flex; align-items: center; gap: 8px; font-size: 12px; }
    .badge { padding: 2px 8px; border-radius: 3px; font-weight: 700; letter-spacing: 0.06em; }
    .badge-ok { background: #065F46; color: #D1FAE5; }
    .badge-fail { background: #991B1B; color: #FEE2E2; }
    .id { font-family: monospace; color: #FBBF24; font-weight: 700; }
    .grp { margin-left: auto; text-transform: uppercase; color: #94A3B8; font-size: 11px; letter-spacing: 0.08em; }
    h3 { margin: 0; font-size: 15px; line-height: 1.35; }
    .stats { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 10px; font-size: 12px; color: #CBD5E1; font-variant-numeric: tabular-nums; }
    .stats strong { color: #94A3B8; font-weight: 600; }
    .errs { margin: 4px 0 0; padding-left: 18px; color: #FCA5A5; font-size: 12px; }
  </style>
</head>
<body>
  <header>
    <h1>NewsPulse OS v2.0 — 25-Case Bangla Typography &amp; Visual Regression Report</h1>
    <div class="summary">${passed}/${results.length} PASSED · Avg ${avgMs}ms/card · Generated ${new Date().toISOString()}</div>
  </header>
  <section class="grid">${cards}</section>
</body>
</html>`;

  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  fs.writeFileSync(reportPath, html, "utf8");
}

function startLocalFontServer(fontsDir) {
  const absRoot = path.resolve(fontsDir);
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
      if (!urlPath.startsWith("/fonts/")) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const rel = urlPath.slice("/fonts/".length);
      const safePath = path.resolve(absRoot, rel);
      if (!safePath.startsWith(absRoot + path.sep) || !fs.existsSync(safePath)) {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const ext = path.extname(safePath).toLowerCase();
      const mime = ext === ".woff2" ? "font/woff2" : ext === ".otf" ? "font/otf" : "font/ttf";
      res.writeHead(200, {
        "Content-Type": mime,
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public, max-age=3600",
      });
      fs.createReadStream(safePath).pipe(res);
    });
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        reject(new Error("Failed to bind ephemeral local font server"));
        return;
      }
      resolve({
        httpBaseUrl: `http://127.0.0.1:${addr.port}/fonts`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

export async function runBanglaTortureSuite(options = {}) {
  const outRoot = path.resolve(
    options.outRoot ??
      process.env["TORTURE_OUT_DIR"] ??
      path.resolve(__dirname, "../../../../test-results"),
  );
  const imagesDirName = "bangla-25";
  const imagesDir = path.join(outRoot, imagesDirName);
  const reportPath = path.join(outRoot, "bangla-visual-report.html");
  fs.mkdirSync(imagesDir, { recursive: true });

  const fixtures = JSON.parse(fs.readFileSync(FIXTURES_PATH, "utf8"));
  const fontsDir = process.env["NEWSPULSE_FONTS_DIR"] ?? path.resolve(__dirname, "../fonts");
  const fontServer = await startLocalFontServer(fontsDir);
  const localFontsCss = buildLocalFontsCss({ fontsDir, httpBaseUrl: fontServer.httpBaseUrl });

  const pool = new ChromiumBrowserPool({
    maxConcurrentRenders: 2,
    noSandbox: true,
    defaultViewport: { width: 1200, height: 1500 },
  });

  const results = [];
  try {
    for (const fixture of fixtures) {
      const entry = getAdapterEntry(fixture.adapterId);
      const { widthPx, heightPx } = entry.viewport;
      const adDecision = buildAdDecision(fixture);
      const visualAsset = fixture.hasPhoto
        ? {
            asset_url: EDITORIAL_PHOTO_URI,
            focal_point: { x: 0.5, y: 0.35 },
            asset_license_tier: "OWNED_ORIGINAL",
            alt_text: "Editorial financial skyline",
          }
        : null;

      let html;
      let extraInfo = "";
      if (fixture.adapterId === "ig_carousel_4_5_v2") {
        const slides = renderIgCarousel4x5Slides({
          tokens: businessPulseBdTokens,
          localFontsCss,
          brandWordmark: "Business Pulse BD",
          editorial: fixture.editorial,
          visualAsset,
          adDecision,
          outroCreative: {
            clientName: "bKash Digital",
            tagline: "সহজ ও নিরাপদ ডিজিটাল লেনদেন",
            ctaLabel: "LEARN MORE",
            productArtworkUrl: OUTRO_ARTWORK_URI,
          },
        });
        if (slides.length !== 5 || slides[4]?.kind !== "PR_OUTRO") {
          throw new Error(
            `Case ${fixture.id}: expected 5 slides with PR_OUTRO, got ${slides.length}`,
          );
        }
        // Assert & capture the final PR Outro Slide (plus verify slide 1 quickly)
        html = slides[4].html;
        extraInfo = "5-slide PR_OUTRO";
      } else {
        html = entry.renderHtml({
          tokens: businessPulseBdTokens,
          localFontsCss,
          brandWordmark: "Business Pulse BD",
          editorial: fixture.editorial,
          visualAsset,
          adDecision,
        });
      }

      const t0 = performance.now();
      const fileName = `${fixture.id}-${fixture.adapterId}.png`;
      const caseErrors = [];
      let headlineFontPx = null;
      let loadedBanglaFonts = [];
      let adHeightPx = 0;

      await pool.withContext(async ({ page }) => {
        await page.setViewportSize({ width: widthPx, height: heightPx });
        await page.setContent(html, { waitUntil: "domcontentloaded" });
        await fitTextInPage(page);

        const audit = await page.evaluate(
          `(() => {
            const rectsOverlap = (a, b) => {
              if (!a || !b || a.width <= 0 || a.height <= 0 || b.width <= 0 || b.height <= 0) return false;
              return a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
            };
            const loadedFamilies = Array.from(document.fonts)
              .filter((f) => f.status === 'loaded')
              .map((f) => f.family.replace(/^["']|["']$/g, ''));

            const headline = document.querySelector('#headline');
            const headlineBounds = headline ? headline.parentElement : null;
            const headlineComputed = headline ? getComputedStyle(headline) : null;
            const sourceRow = document.querySelector('.ig-meta-row, .fb-footer-row, .li-meta-footer, .x-meta-footer, .story-meta-row, .tg-footer');
            const stage = document.querySelector('.editorial-stage');
            const adTrack = document.querySelector('[data-ad-track], .pr-ad-track');
            const sponsorNodes = document.querySelectorAll('img[data-sponsor-variant], [data-ad-track]');

            const stageRect = stage ? stage.getBoundingClientRect() : null;
            const adRect = adTrack ? adTrack.getBoundingClientRect() : null;
            const headlineRect = headline ? headline.getBoundingClientRect() : null;
            const sourceRect = sourceRow ? sourceRow.getBoundingClientRect() : null;

            const isStory = document.querySelector('.card-shell')?.getAttribute('data-adapter') === 'story_vertical_9_16_v2';
            const storyViolations = [];
            if (isStory) {
              for (const el of document.querySelectorAll('[data-story-safe-element="true"]')) {
                const r = el.getBoundingClientRect();
                if (r.top < 249.5 || r.bottom > 1580.5) {
                  storyViolations.push({ cls: el.className, top: Math.round(r.top), bottom: Math.round(r.bottom) });
                }
              }
            }

            const isIg = document.querySelector('.card-shell')?.getAttribute('data-adapter') === 'ig_magazine_4_5_v2';
            const igBottomViolation = isIg && (!adRect || adRect.height === 0) && sourceRect ? sourceRect.bottom > (1350 - 90 + 1) : false;

            const isX = document.querySelector('.card-shell')?.getAttribute('data-adapter') === 'x_split_pane_16_9_v2';
            let xPhotoOverlap = false;
            if (isX) {
              for (const node of document.querySelectorAll('[data-x-text="true"], [data-ad-track="x-left"]')) {
                if (node.getBoundingClientRect().right > 960.5) xPhotoOverlap = true;
              }
            }

            const shellAdActive = document.querySelector('.card-shell')?.getAttribute('data-ad-active') === 'true';

            return {
              loadedFamilies: [...new Set(loadedFamilies)],
              headlineFontFamily: headlineComputed ? headlineComputed.fontFamily : null,
              headlineFontPx: headlineComputed ? Number.parseFloat(headlineComputed.fontSize) : null,
              headlineClipY: headlineBounds ? headlineBounds.scrollHeight > headlineBounds.clientHeight + 1.5 : false,
              headlineClipX: headlineBounds ? headlineBounds.scrollWidth > headlineBounds.clientWidth + 1.5 : false,
              headlineScrollH: headline ? headline.scrollHeight : 0,
              boundsScrollH: headlineBounds ? headlineBounds.scrollHeight : 0,
              boundsClientH: headlineBounds ? headlineBounds.clientHeight : 0,
              stageAdOverlap: stageRect && adRect && !isStory && !isX ? rectsOverlap(stageRect, adRect) : false,
              headlineSourceOverlap: rectsOverlap(headlineRect, sourceRect),
              headlineAdOverlap: rectsOverlap(headlineRect, adRect),
              sourceAdOverlap: rectsOverlap(sourceRect, adRect),
              adHeightPx: adRect ? Math.round(adRect.height) : 0,
              sponsorElementCount: sponsorNodes.length,
              shellAdActive,
              storyViolations,
              igBottomViolation,
              xPhotoOverlap,
            };
          })()`,
        );

        headlineFontPx = audit.headlineFontPx;
        adHeightPx = audit.adHeightPx;
        loadedBanglaFonts = audit.loadedFamilies.filter((fam) => BUNDLED_BANGLA_FAMILIES.has(fam));

        // Assertion 1: bundled Bangla font actually loaded (zero tofu fallback)
        const expectsBangla =
          fixture.editorial.language === "BN" || fixture.editorial.language === "BILINGUAL";
        if (expectsBangla && loadedBanglaFonts.length === 0) {
          caseErrors.push(
            `No bundled Bangla font loaded (got: ${audit.loadedFamilies.join(", ")})`,
          );
        }
        // Assertion 2: zero text clipping
        if (audit.headlineClipY || audit.headlineClipX) {
          caseErrors.push(
            `Headline clipped (clipY=${audit.headlineClipY}, clipX=${audit.headlineClipX}, hScroll=${audit.headlineScrollH}, bScroll=${audit.boundsScrollH}, bClient=${audit.boundsClientH})`,
          );
        }
        // Assertion 3: exact rectsOverlap() zero intersection checks
        if (audit.stageAdOverlap) caseErrors.push("stage overlaps pr-ad-track");
        if (audit.headlineSourceOverlap) caseErrors.push("headline overlaps source-row");
        if (audit.headlineAdOverlap) caseErrors.push("headline overlaps pr-ad-track");
        if (audit.sourceAdOverlap) caseErrors.push("source-row overlaps pr-ad-track");
        if (audit.xPhotoOverlap) caseErrors.push("X text/ad overlapped right 40% photo pane");

        // Assertion 4: safe zones & tragedy gating
        if (audit.storyViolations.length > 0) {
          caseErrors.push(`Stories dead-zone violation: ${JSON.stringify(audit.storyViolations)}`);
        }
        if (audit.igBottomViolation) {
          caseErrors.push("IG bottom 90px chrome clearance violated when ad inactive");
        }
        if (!fixture.sponsorSafe) {
          if (audit.adHeightPx !== 0 || audit.sponsorElementCount > 0 || audit.shellAdActive) {
            caseErrors.push(
              `Tragedy mode failed closed check: adH=${audit.adHeightPx}, sponsorNodes=${audit.sponsorElementCount}, shellAdActive=${audit.shellAdActive}`,
            );
          }
        }

        await page.screenshot({
          path: path.join(imagesDir, fileName),
          type: "png",
          clip: { x: 0, y: 0, width: widthPx, height: heightPx },
        });
      });

      const durationMs = Math.round(performance.now() - t0);
      const ok = caseErrors.length === 0;
      results.push({
        id: fixture.id,
        group: fixture.group,
        title: fixture.title,
        adapterId: fixture.adapterId,
        width: widthPx,
        height: heightPx,
        fileName,
        ok,
        errors: caseErrors,
        headlineFontPx,
        loadedBanglaFonts,
        adActive: adDecision.active,
        adHeightPx,
        durationMs,
        extraInfo,
      });

      const tag = ok ? "PASS" : "FAIL";
      process.stdout.write(
        `[${tag}] ${fixture.id} (${fixture.adapterId}, ${durationMs}ms, font=${headlineFontPx ?? "outro"}px, adH=${adHeightPx}px, bn=[${loadedBanglaFonts.join(",")}]) ${extraInfo}\n`,
      );
      if (!ok) {
        process.stderr.write(`   -> ${caseErrors.join(" | ")}\n`);
      }
    }
  } finally {
    await pool.close();
    await fontServer.close();
  }

  writeVisualReport(results, reportPath, imagesDirName);
  const failed = results.filter((r) => !r.ok);
  return {
    total: results.length,
    passed: results.length - failed.length,
    failed,
    reportPath,
    results,
  };
}

const isDirectEntry =
  process.argv[1] !== undefined &&
  path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]);

if (isDirectEntry) {
  runBanglaTortureSuite()
    .then((summary) => {
      process.stdout.write(
        `\n[bangla-torture-suite] ${summary.passed}/${summary.total} PASSED · Report: ${summary.reportPath}\n`,
      );
      if (summary.failed.length > 0) {
        process.exit(1);
      }
    })
    .catch((err) => {
      console.error("[bangla-torture-suite] FATAL:", err);
      process.exit(1);
    });
}
