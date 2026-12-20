---
trigger: model_decision
description: >-
  Enforce Dockerized HarfBuzz Bangla rendering, font readiness, overflow hard-fails,
  and Chromium BrowserContext pooling when modifying apps/render-service/ or
  packages/design-tokens/.
---

# Scoped Rule: Bangla Render Engine (`apps/render-service/`, `packages/design-tokens/`)

Applies to card templates, layout adapters, font assets, Dockerfiles, Playwright render workers, and token definitions.

## Mandatory Rules

1. **Docker-Only Production Rendering:**
   - Final and visual-regression renders MUST run inside Dockerized Debian/Ubuntu Linux Chromium with `libharfbuzz0b`, `libpango-1.0-0`, and `fontconfig` installed and `fc-cache -fv` executed at image build time.
   - Hard ban on Satori (`@vercel/og`, `next/og`), `node-canvas`, Sharp SVG `<text>`, Python Pillow without `libraqm`, and AI image generators for text overlays.

2. **Bangla Typography Lock (`letter-spacing: 0`):**
   - Enforce `letter-spacing: 0`, `font-kerning: normal`, `font-variant-ligatures: normal`, and `lang="bn"` on every Bangla text run so vowel signs (_kar_) and conjuncts (_juktoborno_) never detach.
   - Bundle all 7 approved fonts locally (`Li Ador Noirrit`, `Hind Siliguri`, `Noto Sans Bengali`, `Anek Bangla`, `Plus Jakarta Sans`, `Newsreader`, `Space Grotesk`) and abort external font CDN requests via Playwright route interception.

3. **Exact Font & Bounding-Box Render Order:**
   - Execute strictly: (1) inject `brand_design_tokens` CSS vars → (2) allocate `--ad-slot-h` (`0px` inactive, safe height active, `min-height: 0` on editorial track) → (3) `await document.fonts.ready` (assert required faces are `status === "loaded"`) → (4) run `fitTextToBoundingBox()` → (5) assert `scrollHeight <= maxHeightPx` and `scrollWidth <= maxWidthPx`.
   - **Overflow Hard Rejection:** If text still overflows at `minFontSizePx`, abort export, throw `TEXT_OVERFLOW_AT_MIN_FONT`, and emit an operator alert. Never silently clip or truncate.

4. **Pooled Chromium `BrowserContext` Caps:**
   - Reuse a long-lived Chromium browser instance with a **bounded pool** of isolated `BrowserContext` instances (explicit `maxConcurrency` / semaphore cap tuned to container RAM).
   - Always close/recycle contexts inside `try`/`finally`, enforce per-render timeouts, abort disallowed network hosts, and recycle browser processes periodically after a fixed render count to prevent memory leaks and zombie Chromium processes.
   - Never spin up one fresh browser binary per card render.
