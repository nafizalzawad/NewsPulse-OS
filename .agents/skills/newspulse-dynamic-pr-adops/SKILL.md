---
name: newspulse-dynamic-pr-adops
description: >-
  Enforce NewsPulse OS v2.0 deterministic dynamic sponsorship and PR AdOps rules:
  CSS Grid slot reflow, default-closed tragedy/sensitivity gating, BST caps,
  competitor collision firewalls, 7-day rolling deficit rotation, luminance-matched
  SVG logos, draft hot-re-render, and immutable delivery ledger logging.
  Use whenever modifying packages/ad-decision-engine, sponsor schemas, or ad slot rendering.
---

# NewsPulse Dynamic PR & AdOps

Non-negotiable architecture and execution contract for `packages/ad-decision-engine`, `packages/db-schema`, `apps/pipeline-workers`, and `apps/render-service`.

## 1. Hard Bans

- **NO hardcoded sponsor logos** inside templates, layout adapters, or component source files.
- **NO static pre-baked banner PNG overlays** composited blindly over finished news cards.
- **NO fixed permanent ad slot heights** that leave dead empty bands when no sponsor is assigned.

## 2. Declarative CSS Grid Slot Reflow

Sponsor space **MUST** be driven by declarative CSS Grid layout reflow via `--ad-slot-h`:

- **Inactive (no eligible sponsor):** `--ad-slot-h: 0px` — editorial content cleanly expands to reclaim 100% of the safe canvas area.
- **Active (sponsor assigned):** `--ad-slot-h: <platform_adapter_safe_height>` (sourced strictly from `brand_design_tokens` for the target adapter, respecting platform safe zones).
- **Editorial Track Requirement:** The editorial grid track **MUST** set `min-height: 0` so content reflows and triggers `fitTextToBoundingBox()` within the remaining height without overflowing the canvas.
- Sponsor injection **MUST** happen before `document.fonts.ready` and `fitTextToBoundingBox()` (see `newspulse-bangla-harfbuzz-renderer`).

## 3. Exact 6-Step Deterministic Execution Order

Every ad decision evaluation MUST run these 6 steps **strictly in order** as a pure, auditable pipeline. Any gate rejection short-circuits deterministically with a structured reason code and `--ad-slot-h: 0px`.

### Step 1 — Default-Closed Tragedy & Sensitivity Hard Gate
- **Default-closed posture:** If the safety classifier fails, times out, returns invalid output, or has missing signals, **BLOCK** sponsorship (`SAFETY_GATE_ERROR_CLOSED`).
- Evaluate the **bilingual denylist** (English + Bangla terms covering death/casualties, disasters, violence, communal unrest, grief, medical emergencies, minors in harm, legal/defamation risk).
- Require safety classifier **`confidence >= 0.90`** for `"safe_for_sponsor"` classification. Anything below `0.90` (even if denylist misses) **BLOCKS** sponsorship (`SAFETY_CONFIDENCE_BELOW_THRESHOLD`).
- Zero sponsor override flags may bypass Step 1.

### Step 2 — BST Time-Window & Daily/Total Cap Check
- Evaluate campaign `startAt` / `endAt` and optional daypart windows strictly in **`Asia/Dhaka` (BST, UTC+6)** — never rely on server local timezone or naive UTC date boundaries for daily pacing.
- Enforce **daily impression/render cap** (BST calendar day) AND **total campaign cap**.
- Drop any campaign that is paused, outside its BST window, or has reached either cap. Compute counts atomically from `ad_delivery_ledger`.

### Step 3 — Brand / Platform / Category Matching
- Filter remaining campaigns strictly matching:
  - Target `brandId`
  - Target `platform` / `adapterId`
  - Allowed `category` allowlist AND excluded `category` blocklist
  - Story language (`bn` / `en` / bilingual) if restricted by campaign contract

### Step 4 — Bilingual Competitor Collision Firewall
- Block any candidate sponsor whose **competitor group / blocked keywords** (English + Bangla aliases, transliterations, and brand variants) appear in:
  - Story headline, deck, body entities, or tags
  - Co-assigned carousel slide / sibling campaign slot in the same post bundle
- Check both exact normalized token matches and registered alias dictionaries.

### Step 5 — Priority Tier + 7-Day Rolling Deficit Share-of-Voice Rotation
- Group eligible candidates by explicit **`priorityTier`** (highest active tier wins exclusively).
- Within the winning tier, select deterministically using **7-day rolling deficit Share-of-Voice (SoV)**:
  - `deficit = targetShare - (deliveredInLast7Days / totalEligibleInLast7Days)` (tie-break deterministically by `campaignId` ascending or oldest `lastDeliveredAt` — never `Math.random()`).
- Record the exact candidate shortlist, scores, and tie-break key in the decision trace.

### Step 6 — Luminance-Matched SVG, Pending Draft Hot-Re-Render & Immutable Ledger
- **Luminance-Matched SVG Variant:** Select the sponsor logo variant based on the effective resolved ad-slot background luminance:
  - Dark surface → `logo_on_dark_svg`
  - Light surface → `logo_on_light_svg`
  - Monochrome / fallback constraint → `logo_mono_svg`
  - Reject raster PNG fallbacks when SVG variants are required by contract.
- **Pending Draft Hot-Re-Render:** Whenever a campaign is activated, paused, capped out, or rotated in a way that affects unpublished queued/pending drafts, enqueue an idempotent hot-re-render job so stale sponsor art is never published.
- **Immutable `ad_delivery_ledger` Logging:** Append an **append-only, immutable** row to `ad_delivery_ledger` (never `UPDATE` or `DELETE` historical ledger rows) capturing `ledgerId`, `draftId`, `postId`, `campaignId`, `brandId`, `adapterId`, `svgVariant`, `decisionTrace`, `safetyConfidence`, `bstDate`, and `createdAt`. Enforce idempotency keys to prevent double-counting retries.

## 4. Verification Checklist

- [ ] Zero hardcoded sponsor logos, static banner PNG overlays, or fixed permanent ad heights.
- [ ] `--ad-slot-h: 0px` when inactive; adapter safe height when active; `min-height: 0` on editorial track.
- [ ] Safety gate fails closed with bilingual denylist + `confidence >= 0.90`.
- [ ] Time windows and daily caps evaluated strictly in `Asia/Dhaka` (BST).
- [ ] Bilingual competitor collision firewall checks EN + BN aliases.
- [ ] Priority tier + deterministic 7-day rolling deficit SoV rotation (no randomness).
- [ ] Correct SVG variant selected (`logo_on_dark_svg`, `logo_on_light_svg`, `logo_mono_svg`).
- [ ] Pending draft hot-re-render wired and `ad_delivery_ledger` enforced append-only/immutable.
