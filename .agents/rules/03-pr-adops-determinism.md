---
trigger: model_decision
description: >-
  Enforce pure deterministic AdOps evaluation, frozen TDD tests, zero Math.random()
  in rotation, and immutable ad_delivery_ledger inserts when modifying
  packages/ad-decision-engine/.
---

# Scoped Rule: PR AdOps Determinism (`packages/ad-decision-engine/`)

Applies to sponsor eligibility, tragedy gating, pacing, competitor collision checks, Share-of-Voice rotation, SVG variant selection, and delivery ledger contracts.

## Mandatory Rules

1. **Pure Deterministic Functions Only:**
   - Core decision functions MUST be pure: given identical `{ story, context, campaigns, ledgerSnapshot, nowUtc }`, they MUST always return the exact same `{ decision, campaignId, svgVariant, adSlotHeightPx, reasonCodes, decisionTrace }`.
   - No hidden global mutable state, no direct database/HTTP I/O inside the decision evaluator, and no implicit `Date.now()` reads (always inject `nowUtc` explicitly for reproducible tests and replays).

2. **Frozen TDD Test Protection:**
   - Contract and golden-trace tests in `packages/ad-decision-engine` (especially tragedy/sensitivity gate tests, BST midnight boundary tests, competitor firewall tests, and SoV deficit tests) are **frozen specifications**.
   - Never weaken, delete, `.skip`, or alter expected outputs of existing tests to force a passing run. Any intentional business-rule change requires explicit spec approval and new versioned test cases.

3. **Zero `Math.random()` in Share-of-Voice Rotation:**
   - `Math.random()` and non-deterministic shuffling are **strictly forbidden** in `packages/ad-decision-engine`.
   - Select within the winning `priorityTier` strictly by **7-day rolling deficit Share-of-Voice** (`targetShare - deliveredShareLast7d`), with deterministic tie-breaking (`oldest lastDeliveredAt`, then `campaignId ASC`).

4. **Default-Closed Gate & Immutable Ledger:**
   - Follow the exact 6-step pipeline defined in `.agents/skills/newspulse-dynamic-pr-adops/SKILL.md`.
   - Safety gate errors, timeouts, or `confidence < 0.90` MUST fail closed (`--ad-slot-h: 0px`).
   - `ad_delivery_ledger` records are strictly **append-only / immutable** with an idempotency key per `(draftId, adapterId, decisionVersion)`. Never `UPDATE` or `DELETE` historical delivery rows; record reversals as new compensating events.
