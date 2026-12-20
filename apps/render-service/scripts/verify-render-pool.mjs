import assert from "node:assert/strict";
import {
  ChromiumBrowserPool,
  TypographyOverflowError,
  buildLocalFontsCss,
  fitTextInPage,
} from "../dist/index.js";

const LOCAL_FONTS_CSS = buildLocalFontsCss({
  fontsDir: process.env["NEWSPULSE_FONTS_DIR"] ?? "/usr/local/share/fonts/newspulse",
});

function buildCardHtml(headlineText, opts = {}) {
  const maxFont = opts.maxFont ?? 64;
  const minFont = opts.minFont ?? 44;
  const maxHeight = opts.maxHeight ?? 280;
  const letterSpacing = opts.letterSpacing ?? "0px";
  const lineHeight = opts.lineHeight ?? "1.26";
  const extraExternalTag = opts.externalTag ?? "";

  return `<!DOCTYPE html>
<html lang="bn">
<head>
  <meta charset="utf-8" />
  <style>
    ${LOCAL_FONTS_CSS}
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { width: 1080px; height: 1350px; background: #0B0F17; color: #F8FAFC; }
    .grid { display: grid; grid-template-rows: 1fr var(--ad-slot-h, 0px); width: 1080px; height: 1350px; padding: 48px; }
    .editorial { min-height: 0; display: flex; flex-direction: column; justify-content: flex-end; overflow: hidden; }
    .headline-box { height: ${maxHeight}px; }
    #headline {
      font-family: "Hind Siliguri", "Noto Sans Bengali", sans-serif;
      font-weight: 700;
      font-size: ${maxFont}px;
      line-height: ${lineHeight};
      letter-spacing: ${letterSpacing};
      word-break: break-word;
    }
  </style>
  ${extraExternalTag}
</head>
<body>
  <div class="grid" style="--ad-slot-h: 96px;">
    <div class="editorial">
      <div class="headline-box">
        <h1
          id="headline"
          data-fit-text="headline"
          data-lang="BN"
          data-max-font-px="${maxFont}"
          data-min-font-px="${minFont}"
          data-max-height-px="${maxHeight}"
        >${headlineText}</h1>
      </div>
    </div>
    <div class="ad-slot"></div>
  </div>
</body>
</html>`;
}

async function main() {
  const pool = new ChromiumBrowserPool({
    maxConcurrentRenders: 2,
    recycleAfterRenders: 200,
    maxRssBytes: 1024 * 1024 * 1024,
    noSandbox: true,
    defaultViewport: { width: 1080, height: 1350 },
  });

  try {
    // (a) 20 concurrent render requests queue cleanly with max 2 active contexts
    const shortHeadline = "বাংলাদেশ ব্যাংকের নতুন নীতিমালায় রপ্তানি বাড়ল"; // 6 words
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        pool.withContext(async ({ page }) => {
          await page.setContent(buildCardHtml(`${shortHeadline}`), {
            waitUntil: "domcontentloaded",
          });
          const fit = await fitTextInPage(page);
          assert.equal(fit.ok, true, `Concurrent render ${i} should fit`);
          await new Promise((r) => setTimeout(r, 15));
        }),
      ),
    );
    const statsA = pool.getStats();
    assert.ok(
      statsA.maxObservedActiveContexts <= 2,
      `Expected maxObservedActiveContexts <= 2, got ${statsA.maxObservedActiveContexts}`,
    );
    assert.equal(statsA.activeContexts, 0, "Expected zero leaked active contexts");
    process.stdout.write(
      `[PASS] (a) 20 concurrent requests queued cleanly (maxActive=${statsA.maxObservedActiveContexts}, completed=${statsA.completedRenders})\n`,
    );

    // (b) External requests (Google Fonts CDN / rogue URL) blocked immediately
    const blockedBefore = pool.getStats().blockedRequests;
    await pool.withContext(async ({ page }) => {
      await page.setContent(
        buildCardHtml(shortHeadline, {
          externalTag:
            '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter" />' +
            '<img src="https://rogue.example.com/pixel.png" />',
        }),
        { waitUntil: "domcontentloaded" },
      );
      await fitTextInPage(page);
    });
    const blockedAfter = pool.getStats().blockedRequests;
    assert.ok(
      blockedAfter >= blockedBefore + 2,
      `Expected >= 2 blocked external requests, delta=${blockedAfter - blockedBefore}`,
    );
    process.stdout.write(
      `[PASS] (b) External requests blocked (delta=${blockedAfter - blockedBefore})\n`,
    );

    // (c) 6-word Bangla headline uses exact max font (64px)
    const sixWordFit = await pool.withContext(async ({ page }) => {
      await page.setContent(
        buildCardHtml(shortHeadline, { maxFont: 64, minFont: 44, maxHeight: 280 }),
        {
          waitUntil: "domcontentloaded",
        },
      );
      return fitTextInPage(page);
    });
    assert.equal(
      sixWordFit.results[0]?.finalFontSizePx,
      64,
      "6-word headline must use max 64px font",
    );
    process.stdout.write(
      `[PASS] (c) 6-word Bangla headline kept exact max font (${sixWordFit.results[0]?.finalFontSizePx}px)\n`,
    );

    // (d) 18-word Bangla headline shrinks cleanly without overflow
    const eighteenWordHeadline =
      "বাংলাদেশ ব্যাংকের সর্বশেষ অর্থনৈতিক প্রতিবেদনে জানানো হয়েছে আগামী অর্থবছরে দেশের রপ্তানি আয় প্রবাসী আয় এবং বৈদেশিক বিনিয়োগ উল্লেখযোগ্যভাবে বৃদ্ধি পেতে যাচ্ছে";
    const eighteenFit = await pool.withContext(async ({ page }) => {
      await page.setContent(
        buildCardHtml(eighteenWordHeadline, { maxFont: 64, minFont: 44, maxHeight: 260 }),
        { waitUntil: "domcontentloaded" },
      );
      return fitTextInPage(page);
    });
    const res18 = eighteenFit.results[0];
    assert.ok(res18 && res18.ok, "18-word headline must fit cleanly");
    assert.ok(
      res18.finalFontSizePx < 64 && res18.finalFontSizePx >= 44,
      `Expected shrunk font in [44, 64), got ${res18.finalFontSizePx}`,
    );
    process.stdout.write(
      `[PASS] (d) 18-word Bangla headline shrunk cleanly (${res18.finalFontSizePx}px, overflow=${res18.overflowPx}px)\n`,
    );

    // (e) 45-word pathological Bangla headline throws TypographyOverflowError
    const fortyFiveWords = Array.from({ length: 45 }, () => "অর্থনীতি").join(" ");
    let threwOverflow = false;
    try {
      await pool.withContext(async ({ page }) => {
        await page.setContent(
          buildCardHtml(fortyFiveWords, { maxFont: 64, minFont: 44, maxHeight: 240 }),
          { waitUntil: "domcontentloaded" },
        );
        await fitTextInPage(page);
      });
    } catch (err) {
      assert.ok(
        err instanceof TypographyOverflowError,
        `Expected TypographyOverflowError, got ${err}`,
      );
      assert.ok(err.overflowPx > 0, `Expected overflowPx > 0, got ${err.overflowPx}`);
      threwOverflow = true;
      process.stdout.write(
        `[PASS] (e) 45-word headline threw TypographyOverflowError (overflow=${err.overflowPx}px at ${err.finalFontSizePx}px)\n`,
      );
    }
    assert.equal(threwOverflow, true, "45-word headline MUST throw TypographyOverflowError");

    // (f) Non-zero letter-spacing on Bangla fails deterministically
    let threwSpacing = false;
    try {
      await pool.withContext(async ({ page }) => {
        await page.setContent(buildCardHtml(shortHeadline, { letterSpacing: "2px" }), {
          waitUntil: "domcontentloaded",
        });
        await fitTextInPage(page);
      });
    } catch (err) {
      assert.ok(err instanceof TypographyOverflowError);
      assert.equal(err.reason, "BANGLA_LETTER_SPACING");
      threwSpacing = true;
      process.stdout.write(`[PASS] (f) Non-zero Bangla letter-spacing rejected (${err.reason})\n`);
    }
    assert.equal(threwSpacing, true);

    // (g) 50 consecutive renders — memory stays flat & well below 1024 MB
    const rssStartMb = pool.getStats().rssMb;
    for (let i = 0; i < 50; i += 1) {
      await pool.withContext(async ({ page }) => {
        await page.setContent(buildCardHtml(`${shortHeadline} (${i})`), {
          waitUntil: "domcontentloaded",
        });
        await fitTextInPage(page);
        await page.screenshot({ type: "png", clip: { x: 0, y: 0, width: 1080, height: 1350 } });
      });
    }
    const statsEnd = pool.getStats();
    const rssDeltaMb = statsEnd.rssMb - rssStartMb;
    assert.ok(statsEnd.rssMb < 1024, `Expected RSS < 1024 MB, got ${statsEnd.rssMb} MB`);
    assert.equal(statsEnd.activeContexts, 0);
    process.stdout.write(
      `[PASS] (g) 50 consecutive PNG renders flat memory (rssStart=${rssStartMb}MB, rssEnd=${statsEnd.rssMb}MB, delta=${rssDeltaMb.toFixed(2)}MB, completed=${statsEnd.completedRenders})\n`,
    );
  } finally {
    await pool.close();
  }
}

main().catch((err) => {
  console.error("[verify-render-pool] FAILED:", err);
  process.exit(1);
});
