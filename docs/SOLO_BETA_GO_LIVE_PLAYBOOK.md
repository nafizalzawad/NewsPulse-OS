# NewsPulse OS v2.0 — 14-Day Solo Beta Go-Live Playbook

> **Migration Note:** The beta telemetry scorecard SQL view is sequenced as [`0007_beta_telemetry_views.sql`](../packages/db-schema/supabase/migrations/0007_beta_telemetry_views.sql) (after existing `0005_social_accounts_needs_reauth.sql` and `0006_post_analytics_status.sql`) to preserve strictly monotonic Supabase migrations.

---

## 1. Closed Solo Beta Configuration Profile

- **Environment Template:** [`.env.beta.template`](../.env.beta.template) (zero real secrets)
- **Idempotent Seeder:** `node scripts/seed-solo-beta.ts` (supports `--dry-run`)
- **Active Brand:** `business-pulse-bd` (`BILINGUAL`, **`auto_publish_tier1_enabled = FALSE`** for Days 1–7)
- **Active Day 1 Channels ONLY (Private Test Accounts):**
  - Private Test Facebook Page (`4:5` feed + `1:1` breaking)
  - Private Test Instagram Business Account (`4:5` magazine + 4–6 slide carousel)
  - Private Test Telegram Channel (`16:9` dark-mode native card)
  - **OFF until Day 15:** LinkedIn, X (`ENABLE_X_PUBLISHER=false`), Remotion (`ENABLE_MOTION_STUDIO=false`)
- **News Feeds:** 8 live Bangladeshi RSS/web portals polled every `15` minutes
- **Mock PR Sponsorship Flights:**
  - `bKash (Beta Mock)` — Priority-2 `60%` SoV (blocks `Nagad`, `Rocket`, `Upay`, `নগদ`, `রকেট`, `উপায়`)
  - `City Bank (Beta Mock)` — Priority-2 `40%` SoV (blocks `BRAC Bank`, `Dutch-Bangla`, `EBL`, `ব্র্যাক ব্যাংক`, `ডাচ-বাংলা`, `ইবিএল`)
  - `bKash (Beta Mock)` — Scheduled **24-hour Priority-1 Flash Takeover** (starts Day 2 BST)
- **Hard Safety Caps:** **`$5.00/day`** combined AI + Firecrawl ceiling (`$4.00` LLM + `200` Firecrawl credits), **`35 min`** minimum publish interval per `(brand, platform)`.

---

## 2. Day-by-Day Operator Checklist (14 Days)

### Phase A — Days 1–7: 100% HITL Visual & Fact Precision (`auto_publish_tier1_enabled = FALSE`)

- [ ] **Day 1 — Infrastructure & Seed Bring-Up**
  - Push Migrations `0001`–`0007` (`npx supabase db push`).
  - Run `node scripts/seed-solo-beta.ts` against beta Supabase.
  - Deploy VPS stack (`infra/production/docker-compose.prod.yml`) + Vercel dashboard.
  - Confirm `/status` on Telegram replies cleanly and Redis port `6379` is NOT publicly bound.
- [ ] **Day 2 — 24h Priority-1 Flash Takeover & Tragedy Override**
  - Verify the scheduled `bKash` Flash Takeover activates automatically via `pg_cron` BST boundary.
  - Approve 5–10 real Bangla/English cards via Telegram inline buttons (`[Approve & Publish]`) and visually inspect Bangla conjuncts on both iOS and budget Android screens.
  - Verify any breaking tragedy/accident story strips `bKash` immediately (`--ad-slot-h: 0px`, `0` ledger rows).
- [ ] **Day 3 — Competitor Collision Firewall Verification**
  - Confirm any story mentioning `Nagad`/`নগদ` routes away from `bKash` to `City Bank` (or clean ad-free).
- [ ] **Day 4 — Emergency Sponsor Kill Switch Drill**
  - Trigger `/pause_sponsor bKash` from Telegram (or `/app/ad-ops` Kill Switch) and verify pending drafts re-render cleanly in `< 5s`. Re-activate after inspection.
- [ ] **Day 5 — Rate-Limit, Anti-Spam & Token Rotation Audit**
  - Confirm `35`-minute interval holds between consecutive publishes on FB/IG/Telegram.
  - Confirm `/app/system` shows zero degraded sources (`consecutive_failures < 3`) and healthy OAuth expiry countdowns.
- [ ] **Day 6 — Analytics Harvester Check (`+2h`, `+24h`, `+48h`)**
  - Verify `post_analytics` rows populate cleanly and `ad_delivery_ledger` updates `reach_24h`, `impressions_48h`, `engagement_48h` without immutability trigger errors.
- [ ] **Day 7 — Week 1 Scorecard Review**
  - Query `SELECT * FROM public.v_beta_daily_scorecard ORDER BY bst_date DESC LIMIT 7;`.
  - Only proceed to Phase B if Days 1–7 record **0 tragedy ad leaks**, **0 competitor collisions**, and **0 typography overflows**.

### Phase B — Days 8–14: Assisted Tier-1 Auto-Publish & Mock PR Billing PoP

- [ ] **Day 8 — Optional Tier-1 Auto-Publish Toggle**
  - Flip `brands.auto_publish_tier1_enabled = TRUE` **only** for low-risk corroborated `TIER_1_AUTO` categories (`ECONOMY`, `TECH`, `FINTECH`, `CRICKET`, `LIFESTYLE`). Keep `TIER_2` & `TIER_3` strictly HITL.
- [ ] **Days 9–11 — Sustained Soak & Cost Discipline**
  - Monitor daily spend stays well below `$5.00/day` and `avg_source_to_card_latency_sec < 180s`.
  - Verify nightly encrypted Redis RDB backups land in private `newspulse-backups-prod`.
- [ ] **Day 12 — Mock PR Client PoP PDF & CSV Export**
  - Open `/app/pop-reports`, filter `bKash (Beta Mock)`, export **UTF-8 BOM CSV** (open in Excel — confirm Bangla renders cleanly) and **HarfBuzz A4 Landscape PDF** (verify thumbnails, BST timestamps, hashes, and KPI scorecard).
- [ ] **Day 13 — Watchdog & Rollback Readiness**
  - Review Telegram watchdog history (zero spam loops, 30-min anti-flap active) and verify GHCR `:rollback` tag exists.
- [ ] **Day 14 — Final Go/No-Go Production Promotion Gate**
  - Run the scorecard query across all 14 days and sign off every threshold below before connecting public pages or onboarding paying PR sponsors.

---

## 3. Hard Go / No-Go Production Promotion Criteria

Every single metric below **MUST** be green across **14 consecutive BST days** in `public.v_beta_daily_scorecard` (plus VPS container logs):

| Gate Metric                        | Required Threshold      | Source                                                      |
| ---------------------------------- | ----------------------- | ----------------------------------------------------------- |
| **Tragedy Ad Leaks**               | **`= 0`** (hard fail)   | `v_beta_daily_scorecard.tragedy_ad_leaks`                   |
| **Competitor Collision Leaks**     | **`= 0`** (hard fail)   | `v_beta_daily_scorecard.competitor_collision_leaks`         |
| **Pass A/B Numeric Fidelity**      | **`> 99.5%`**           | `v_beta_daily_scorecard.fact_audit_first_pass_accuracy_pct` |
| **Typography Overflows**           | **`= 0`**               | `v_beta_daily_scorecard.typography_overflow_count`          |
| **Bangla Shaping QA**              | **`100%` clean**        | Daily mobile screenshot review + CI 25-case report          |
| **Source-to-Card Latency**         | **`< 180s`** avg        | `v_beta_daily_scorecard.avg_source_to_card_latency_sec`     |
| **Render Time per Card**           | **`< 2,500 ms`** avg    | `v_beta_daily_scorecard.avg_render_time_ms`                 |
| **SoV Delivery Variance (Tier 2)** | **`<= ±2.0%`**          | `v_beta_daily_scorecard.sov_delivery_variance_pct`          |
| **Daily AI + Firecrawl Cost**      | **`<= $5.00/day`**      | `v_beta_daily_scorecard.daily_ai_firecrawl_cost_usd`        |
| **Container OOM Restarts**         | **`= 0`**               | `docker inspect` restart count on VPS                       |
| **PoP Billing PDF + CSV Export**   | **Verified end-to-end** | `/app/pop-reports` HarfBuzz PDF + Excel BOM CSV             |

```sql
-- 14-Day Go/No-Go Check Query (run in Supabase SQL Editor under authenticated operator role)
SELECT
  COUNT(*) AS days_recorded,
  SUM(tragedy_ad_leaks) AS total_tragedy_leaks,
  SUM(competitor_collision_leaks) AS total_competitor_leaks,
  MIN(fact_audit_first_pass_accuracy_pct) AS worst_first_pass_accuracy_pct,
  SUM(typography_overflow_count) AS total_overflows,
  ROUND(AVG(avg_source_to_card_latency_sec), 2) AS avg_latency_sec,
  ROUND(AVG(avg_render_time_ms), 2) AS avg_render_ms,
  MAX(sov_delivery_variance_pct) AS worst_sov_variance_pct,
  MAX(daily_ai_firecrawl_cost_usd) AS peak_daily_cost_usd
FROM public.v_beta_daily_scorecard
WHERE bst_date >= (NOW() AT TIME ZONE 'Asia/Dhaka')::DATE - 13;
```
