---
trigger: model_decision
description: >-
  Enforce split-tier LLM routing, programmatic fact/number/entity verification,
  BullMQ idempotency keys, and daily spend circuit breakers when modifying
  apps/pipeline-workers/.
---

# Scoped Rule: AI Pipeline Safety (`apps/pipeline-workers/`)

Applies to ingestion, Firecrawl scraping, LLM synthesis/translation, safety classification, media rights checks, BullMQ queues/workers, and publishing workers.

## Mandatory Rules

1. **Split-Tier LLM Routing:**
   - Route high-volume triage, classification, and extraction tasks to fast/cost-efficient tier models; reserve high-capability reasoning models strictly for nuanced editorial synthesis, bilingual rewriting, or flagged escalation cases.
   - Validate every LLM response strictly with Zod (`packages/shared-contracts`). Reject malformed JSON, unexpected keys, CSS/hex style leakage, or ungrounded claims immediately.
   - Always configure explicit request timeouts, bounded exponential backoff, and deterministic fallback provider routing.

2. **Programmatic Number & Entity Verification:**
   - Never trust LLM output verbatim for factual accuracy. Run deterministic programmatic verification comparing **all numbers, currencies, percentages, dates, times, and named entities** in the generated draft against the extracted source facts (`sourceBundle`).
   - Any unmatched number, altered unit/currency, hallucinated entity, or missing source attribution MUST halt auto-publish and route the draft to human review with a structured mismatch report.

3. **Mandatory Idempotency Keys on Every BullMQ Job:**
   - Every enqueued job across ingestion, synthesis, rendering, hot-re-render, and publishing MUST carry a deterministic `jobId` / idempotency key derived from business identity (e.g., `render:<draftId>:<adapterId>:<tokenVersion>:<adDecisionHash>`).
   - Workers MUST be safe to retry on crash or network timeout — never double-publish to Meta/Telegram or double-charge `ad_delivery_ledger`.

4. **Daily API Spend Circuit Breakers:**
   - Before invoking any paid LLM, Firecrawl, or ad-spend API, atomically check the UTC daily spend accumulator against `DAILY_CAP_LLM_USD`, `DAILY_CAP_FIRECRAWL_CREDITS`, and `DAILY_CAP_AD_SPEND_USD`.
   - At `SPEND_CAP_WARN_RATIO`, send a Telegram operator warning. At `100%` of any cap (or when `KILL_SWITCH_ENABLED=true`), **trip the circuit breaker**, pause paid jobs cleanly without data loss, and alert the operator.

5. **Copyright & Source Hygiene:**
   - Never scrape or ingest copyrighted third-party news photography without recorded license/rights metadata. Respect publisher `robots.txt`/terms and record canonical source URLs for every fact.
