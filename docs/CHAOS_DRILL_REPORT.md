# NewsPulse OS v2.0 — Chaos & Failure-Injection Drill Report

- **Executed At (UTC):** `2026-12-21T15:54:02.556Z`
- **Overall Result:** **7 / 7 PASSED**
- **Execution Mode:** In-process deterministic drills against compiled production modules (`@newspulse/ad-decision-engine`, `@newspulse/design-tokens`, `@newspulse/pipeline-workers`, `@newspulse/render-service`). Note: Docker Desktop daemon is offline in this host session, so Drill 7 exercised the real `ChromiumBrowserPool` semaphore logic without launching live Dockerized Chromium/Supabase/Redis containers.

| Drill   | Scenario                                               | Status | Measured Time | Key Metrics                                                                                                                         | Notes                                                                                                     |
| ------- | ------------------------------------------------------ | ------ | ------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| DRILL-1 | Tragedy Breaking News vs Priority-1 Flash Takeover     | PASS   | 2.3 ms        | `{"sponsorSafe":false,"riskTier":"TIER_3_MANDATORY_HITL","adReason":"TRAGEDY_AD_BLOCKED","adSlotHeightPx":0,"ledgerRowsWritten":0}` | Flash Takeover P1 overridden; zero sponsor DOM and zero ledger inserts.                                   |
| DRILL-2 | Competitor Collision Under Multi-Sponsor SoV Rotation  | PASS   | 3.46 ms       | `{"story4Sponsor":"adv-city","bkashDelivered":6,"cityBankDelivered":4}`                                                             | Bangla possessive 'নগদের' blocked bKash on story #4; 60/40 SoV recovered to exact 6/4.                    |
| DRILL-3 | Emergency Sponsor Kill Switch Mid-Queue (< 5s SLA)     | PASS   | 1.02 ms       | `{"affectedDrafts":5,"rerenderedCleanUrls":5,"slaMs":5000,"measuredMs":1.02}`                                                       | All 5 Grameenphone drafts stripped at Priority-1 with fresh clean HTML/URLs well under 5s.                |
| DRILL-4 | Subtle Financial Hallucination Injection (50 bps → 5%) | PASS   | 1.84 ms       | `{"numericFidelityPassed":false,"mismatchCount":7,"riskTier":"TIER_3_MANDATORY_HITL"}`                                              | Pass A deterministic numeric guard caught altered 5% & 15% values and escalated to TIER_3_MANDATORY_HITL. |
| DRILL-5 | Broken Domestic News Portal + Firecrawl Fallback       | PASS   | 12.98 ms      | `{"firecrawlRescued":1,"firecrawlFallbacks":1,"consecutiveFailures":3,"telegramAlertsFired":1}`                                     | HTTP 403 transparently fell back to Firecrawl; 3 consecutive total failures fired exactly 1 alert.        |
| DRILL-6 | Meta HTTP 429 Rate Limit + Worker Crash Recovery       | PASS   | 1.8 ms        | `{"http429Retries":2,"replayStatus":"SKIPPED_ALREADY_PUBLISHED","nextPostStatus":"DEFERRED","nextPostDelayMin":30}`                 | 2x HTTP 429 retried cleanly; crash replay skipped duplicate; next post deferred 30 min.                   |
| DRILL-7 | Chromium Render Burst (15 Concurrent Stories)          | PASS   | 248.45 ms     | `{"completedBatches":15,"maxConcurrentContexts":2,"rssBeforeMb":200.16,"rssAfterMb":200.23}`                                        | Pool semaphore strictly capped 15 concurrent bursts at max 2 active contexts; 0 timeouts, 0 OOM.          |

## Verification Sign-Off

- Emergency Sponsor Kill Switch SLA (`< 5,000 ms`): **1.02 ms** (PASS)
- Tragedy Override vs Priority-1 Flash Takeover: **0** sponsor pixels / **0** ledger inserts (PASS)
- Competitor Collision (`নগদের` → bKash blocked): Routed to City Bank, **6/4** exact SoV recovery (PASS)
- Financial Hallucination (`50 bps` → `5%`): Caught deterministically by Pass A + escalated to `TIER_3_MANDATORY_HITL` (PASS)
- Portal 403 → Firecrawl Fallback + 3-failure Alert: **1** exact alert fired (PASS)
- Meta HTTP 429 + Crash Replay + 35-min Pacing: **0** duplicates, next post deferred (PASS)
- 15-Batch Render Burst Semaphore: Max **2** concurrent contexts, **15/15** complete, zero OOM (PASS)
