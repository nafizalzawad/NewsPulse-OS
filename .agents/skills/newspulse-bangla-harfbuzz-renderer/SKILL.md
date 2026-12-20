---
name: newspulse-bangla-harfbuzz-renderer
description: >-
  Enforce production Bangla and bilingual typography shaping via Dockerized
  Linux Playwright Chromium (HarfBuzz/Pango/fontconfig), locally bundled fonts,
  strict render ordering, overflow hard-fails, and zero letter-spacing on Bangla.
  Use whenever implementing or debugging card rendering, font loading, text fitting,
  or Docker images for apps/render-service.
---

# NewsPulse Bangla HarfBuzz Renderer

Non-negotiable rendering contract for `apps/render-service`. Bangla OpenType shaping (*juktoborno* conjuncts, reph, *kar* vowel sign reordering) MUST be shaped by HarfBuzz inside Chromium.

## 1. Hard Engine Bans

The following engines **MUST NEVER** be used to render Bangla text or editorial text overlays:

- **Satori** (`@vercel/og`, `next/og`) — breaks complex Indic/Bangla conjunct shaping
- **`node-canvas` / Cairo without HarfBuzz shaping** — detaches vowel signs and corrupts ligatures
- **Sharp SVG text rendering (`<text>` via librsvg)** — inconsistent font fallback and broken Bangla shaping
- **Python Pillow without `libraqm`** — unshaped code-point rendering
- **AI image generators (Midjourney, Flux, Gemini Image, DALL-E, etc.)** — banned for rendering any text overlay, headline, number, date, or sponsor copy

## 2. Mandated Runtime Stack

All card rendering MUST run inside **Dockerized Debian/Ubuntu Linux** executing **Playwright Chromium** with native text-shaping libraries explicitly installed and verified at image build time:

- `libharfbuzz0b`
- `libpango-1.0-0`
- `fontconfig`

Run `fc-cache -fv` during Docker build and include a container health/startup check asserting the required font families resolve via `fc-list`. Never rely on host OS fonts (especially macOS/Windows dev machines) for final visual output.

## 3. Locally Bundled Fonts (ZERO External CDN Fetches)

Bundle all approved WOFF2/TTF font assets directly inside the repository / Docker image and serve them from local disk or inlined `file://`/local-HTTP `@font-face` declarations with `font-display: block`:

- **Bangla Families:**
  - `Li Ador Noirrit`
  - `Hind Siliguri`
  - `Noto Sans Bengali`
  - `Anek Bangla`
- **Latin / Numeric Families:**
  - `Plus Jakarta Sans`
  - `Newsreader`
  - `Space Grotesk`

**Zero runtime external font fetches:** Block outbound requests to `fonts.googleapis.com`, `fonts.gstatic.com`, CDNs, or third-party font hosts in Playwright route interception (`page.route` abort). A render MUST succeed completely offline once input photo assets are staged.

## 4. Exact Deterministic Render Sequence

Every render job **MUST** execute these 5 steps in strict order — never reorder or skip a step:

1. **Inject Tokens:** Apply versioned `brand_design_tokens` JSON as CSS custom properties on `:root`, along with semantic editorial payload and `adapterId` layout rules.
2. **Allocate CSS Grid `--ad-slot-h`:** Set `--ad-slot-h` BEFORE text measurement (`0px` when no sponsor is active, or the adapter's safe active sponsor height when assigned). Ensure the editorial track uses `min-height: 0` so grid reflow constrains text accurately.
3. **Await Font Readiness:** Execute `await document.fonts.ready` and verify every required `FontFace` for the rendered script actually reached `status === "loaded"`. Fail immediately if a font fell back or failed to load.
4. **Run `fitTextToBoundingBox()`:** Iteratively shrink headline/deck/body font size in deterministic steps down to the token-defined `minFontSizePx` inside the post-reflow bounding box.
5. **Verify Overflow & Capture:** Assert `el.scrollHeight <= maxHeightPx` (and `el.scrollWidth <= maxWidthPx`) for every text region.
   - **Hard Fail & Alert:** If overflow remains at `minFontSizePx`, **ABORT** the PNG/WebP export, emit a structured render failure error (`TEXT_OVERFLOW_AT_MIN_FONT`), and trigger an operator alert (Telegram/queue DLQ). Never silently clip, truncate with unintended ellipsis, or ship an overflowing card.

## 5. Bangla Typography Rules

- **`letter-spacing: 0` (MANDATORY):** Always enforce `letter-spacing: 0` (and `font-kerning: normal; font-variant-ligatures: normal`) on all Bangla text runs, including uppercase-styled kickers, badges, and headlines. Non-zero letter-spacing detaches vowel signs (*kar*) and fractures conjuncts (*juktoborno*).
- Set `lang="bn"` on Bangla containers (and `lang="en"` on English runs) so Chromium selects correct OpenType `locl` shaping tables.
- Preserve generous Bangla line-height from `brand_design_tokens` (Bangla ascenders/descenders and *kar* glyphs exceed typical Latin cap height — never reuse Latin tight leading).
- Keep mixed Bangla + Latin numerals/terms cleanly isolated with `<span lang="en">` when token styling switches font families.

## 6. Verification Gate

- [ ] No banned engine (Satori, `node-canvas`, Sharp `<text>`, Pillow without `libraqm`, AI image text) exists in render pipeline.
- [ ] Dockerfile installs `libharfbuzz0b`, `libpango-1.0-0`, `fontconfig` and runs `fc-cache -fv`.
- [ ] All 7 required font families load locally with Playwright blocking external font CDNs.
- [ ] Render executes strictly: tokens -> `--ad-slot-h` -> `document.fonts.ready` -> `fitTextToBoundingBox()` -> `scrollHeight <= maxHeightPx`.
- [ ] Overflow at `minFontSizePx` hard-fails and alerts (no silent clipping).
- [ ] All Bangla selectors enforce `letter-spacing: 0`.
