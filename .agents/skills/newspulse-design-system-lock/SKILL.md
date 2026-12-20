---
name: newspulse-design-system-lock
description: >-
  Enforce NewsPulse OS v2.0 Two-Layer Design Architecture, versioned
  brand_design_tokens, dedicated platform layout adapters, safe zones,
  WCAG contrast floors, scrims/grain/hairline primitives, and visual anti-pattern bans.
  Use whenever building, reviewing, or modifying card templates, layout adapters,
  design tokens, or LLM editorial payload schemas.
---

# NewsPulse Design System Lock

Non-negotiable architectural contract for all visual output across `packages/design-tokens`, `packages/shared-contracts`, `apps/render-service`, and `apps/web-dashboard`.

## 1. Two-Layer Design Architecture (Hard Separation)

- **Layer 1 — Editorial Semantic JSON (LLM boundary):**
  - Editorial LLMs **MUST NEVER** output CSS, inline styles, Tailwind classes, hex/RGB/HSL colors, font names, font sizes, line heights, padding, or pixel coordinates.
  - LLMs output **only** Zod-validated semantic JSON (e.g., `headline`, `kicker`, `summary`, `category`, `urgency`, `sourceAttribution`, `language`, `quote`, `mediaRef`, `ctaIntent`).
  - Reject any LLM payload containing raw HTML/CSS markup or style keys at schema validation time.
- **Layer 2 — Deterministic Tokenized Renderer:**
  - Every visual property (color, surface, scrim stop, typography scale, font family, radius, border width, spacing, grain opacity, shadow) **MUST** resolve from versioned `brand_design_tokens` JSON (with explicit `tokenVersion`, e.g., `v2.0.0`).
  - Hardcoded hex literals or magic pixel sizes inside template components are forbidden outside token definitions.
  - Persist `tokenVersion` + `adapterId` on every rendered artifact metadata record for full reproducibility.

## 2. Dedicated Platform Layout Adapters (Zero Lazy Cropping)

Cross-platform cropping, aspect-ratio stretching, or downscaling one master PNG to fit another channel is **strictly banned**. Every output channel **MUST** render through its own dedicated layout adapter:

| Adapter ID | Ratio | Channel Purpose |
| --- | --- | --- |
| `ig_magazine_4_5_v2` | `4:5` | Instagram single editorial magazine card |
| `ig_carousel_4_5_v2` | `4:5` | Instagram multi-slide carousel deck |
| `fb_feed_4_5_v2` | `4:5` | Facebook primary feed editorial card |
| `fb_breaking_1_1_v2` | `1:1` | Facebook breaking-news square alert card |
| `li_editorial_paper_4_5_v2` | `4:5` | LinkedIn high-trust editorial paper card |
| `x_split_pane_16_9_v2` | `16:9` | X/Twitter split-pane card (`60/40` media/text split) |
| `story_vertical_9_16_v2` | `9:16` | IG/FB Stories vertical frame |
| `telegram_card_16_9_v2` | `16:9` | Telegram high-contrast broadcast card |

New channel formats require registering a versioned adapter ID in `@newspulse/shared-contracts` and `@newspulse/design-tokens` before rendering.

## 3. Platform Safe Zones

No headline, kicker, source credit, logo, or sponsor slot may intrude into platform UI chrome dead zones:

- **Stories (`story_vertical_9_16_v2`):** Top `250px` dead zone AND bottom `340px` dead zone (completely clear of critical text, badges, and ad slots).
- **Instagram Feed / Carousel (`ig_magazine_4_5_v2`, `ig_carousel_4_5_v2`):** Bottom chrome clearance `90px` (avoid overlapping dot indicators, tags, and action chrome).
- **X Split-Pane (`x_split_pane_16_9_v2`):** Strict `60/40` horizontal split pane (never overlay full-width dense copy over the focal media zone).
- **Outer Margin Floor:** Enforce token-defined outer safe padding on every adapter; clipping at canvas edges is a render failure.

## 4. Contrast, Depth & Editorial Polish Standards

- **WCAG AA Contrast Floors:**
  - Standard adapters: **`>= 4.5:1`** contrast ratio for body/metadata/kicker text against its resolved effective surface (computed post-scrim).
  - Telegram (`telegram_card_16_9_v2`): **`>= 7.0:1`** (WCAG AAA-level legibility for small mobile previews).
  - Fail visual QA checks if text-on-image fails luminance contrast.
- **5-Stop Exponential Scrims:** Use non-linear 5-stop exponential alpha gradients (defined in `brand_design_tokens`) behind text layered over photography. Never use flat single-opacity black slabs or abrupt 2-stop linear fades.
- **Subtle SVG Grain Overlay:** Apply a deterministic `2%–3%` opacity SVG turbulence/noise grain overlay to eliminate digital gradient banding and preserve print-editorial texture.
- **1px Architectural Hairlines:** Use `1px` crisp architectural hairline dividers from token palette (e.g., alpha-calibrated neutral rules) for hierarchy — never heavy rounded card borders or drop-shadow stacks.

## 5. Banned AI Clichés

Immediately reject PRs, templates, or tokens introducing:

- Neon glows, outer-glow text shadows, or cyberpunk cyan/magenta/purple accents
- Rainbow or multi-hue mesh gradients
- Clip-art or OS emojis used as UI icons, bullets, category markers, or status badges (use stroke-consistent monochrome SVG icons only)
- Glassmorphic blur cards stacked over busy news photos
- Synthetic "AI badge" sparkles, cheesy starburst stickers, or exaggerated rounded pill clutter

## 6. Review Checklist

- [ ] Zero CSS, hex codes, font sizes, or coordinates in LLM prompt output schemas.
- [ ] All visual values resolve from versioned `brand_design_tokens`.
- [ ] Target adapter is one of the 8 registered `*_v2` adapters (no cropped reuse).
- [ ] Safe zones respected (`250px`/`340px` Stories, `90px` IG bottom chrome, `60/40` X split).
- [ ] Contrast verified (`>= 4.5:1` general, `>= 7.0:1` Telegram).
- [ ] 5-stop exponential scrim, `2%–3%` SVG grain, and `1px` hairlines active; zero banned clichés.
