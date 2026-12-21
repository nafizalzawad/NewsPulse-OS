# NewsPulse OS

Production monorepo for **NewsPulse OS v2.0** — built with strict TypeScript precision, deterministic Turborepo pipelines, and solo-operator ergonomics.

- **Repository:** <https://github.com/nafizalzawad/NewsPulse-OS>
- **Runtime Target:** Node.js `22` LTS (pinned in [`.nvmrc`](.nvmrc) and [`package.json`](package.json))
- **Package Manager:** `pnpm` workspaces (`pnpm@12.16.1`)
- **Build Orchestrator:** Turborepo ([`turbo.json`](turbo.json))

> **New here?** Start with the plain-English [**Simple Operator Manual (Grade-8 Friendly)**](docs/OPERATOR_MANUAL_SIMPLE.md) to run the whole newsroom in 10 minutes a day with zero coding.
>
> **Maintenance Rule:** Update this `README.md` (including the [Milestone Log](#milestone-log)) after every major milestone before pushing to `main`.

---

## Directory Architecture

```text
newspulse-os/
├── .agents/
│   ├── skills/              # Agent skill definitions
│   ├── rules/               # Persistent engineering & safety rules
│   └── hooks/               # Agent lifecycle hooks
├── apps/
│   ├── web-dashboard/       # @newspulse/web-dashboard (placeholder: Next.js 15/16)
│   ├── render-service/      # @newspulse/render-service (placeholder: Playwright / HarfBuzz)
│   ├── pipeline-workers/    # @newspulse/pipeline-workers (placeholder: BullMQ TS workers)
│   └── motion-studio/       # @newspulse/motion-studio (placeholder: Phase 2 Remotion worker)
├── packages/
│   ├── design-tokens/       # @newspulse/design-tokens
│   ├── ad-decision-engine/  # @newspulse/ad-decision-engine
│   ├── db-schema/           # @newspulse/db-schema (hosts `db:migrate`)
│   └── shared-contracts/    # @newspulse/shared-contracts
├── scripts/
│   └── harness/             # Automated verification & hook scripts
├── .env.example             # Grouped service env template (zero real secrets)
├── eslint.config.mjs        # Root ESLint flat config (strict, zero warnings)
├── tsconfig.base.json       # Strict TS baseline + workspace path aliases
├── turbo.json               # Deterministic Turborepo task pipeline
└── vitest.workspace.ts      # Vitest workspace discovery across apps & packages
```

### TypeScript Precision Baseline

All workspaces extend [`tsconfig.base.json`](tsconfig.base.json) with:

- `strict: true`
- `noUncheckedIndexedAccess: true`
- `exactOptionalPropertyTypes: true`
- `noImplicitReturns: true`
- `noFallthroughCasesInSwitch: true`
- `noUnusedLocals: true` / `noUnusedParameters: true`
- `noPropertyAccessFromIndexSignature: true`
- `verbatimModuleSyntax: true` / `isolatedModules: true`

Path aliases map directly to workspace sources:

- `@newspulse/shared-contracts`
- `@newspulse/design-tokens`
- `@newspulse/ad-decision-engine`
- `@newspulse/db-schema`

---

## Prerequisites

- **Node.js 22 LTS** (`nvm use` reads `.nvmrc`).
  - Note: `package.json` specifies `"node": ">=22.0.0 <23.0.0"` to pin CI/Docker to 22 LTS without setting `engine-strict=true` locally.
- **pnpm 12.16.1** (or Corepack enabled).
- **Git 2.40+** (line endings enforced via [`.gitattributes`](.gitattributes)).

---

## Environment Setup

1. Copy the template:

   ```bash
   cp .env.example .env
   ```

   _(Windows PowerShell: `Copy-Item .env.example .env`)_

2. Populate required service credentials locally. **Never commit `.env`, `.env.*`, or `*.local` files** — `.gitignore` blocks all of them except `.env.example`.

3. Generate a 256-bit `ENCRYPTION_MASTER_KEY` locally:

   ```bash
   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
   ```

Grouped services in [`.env.example`](.env.example): Runtime, Supabase, Redis, Cloudflare R2, Firecrawl, LLM Providers, Meta Graph API, Telegram Bot, Encryption Master Key, and Daily Spend Caps.

---

## Solo-Operator Commands

Run from the repository root:

```bash
# Install workspace dependencies deterministically
pnpm install

# Core quality gate (must pass with zero warnings before pushing)
pnpm turbo typecheck lint

# Build all workspaces in topological order
pnpm build

# Run unit tests across all workspaces
pnpm test

# Run visual regression suite (render-service)
pnpm test:visual

# Run database migrations (db-schema)
pnpm db:migrate

# Formatting check / autofix
pnpm format:check
pnpm format

# Lint root config files explicitly
pnpm lint:root

# Audit installed agent skills (YAML frontmatter, count <= 18, metadata < 3,500 tokens)
node scripts/harness/audit-skills.mjs

# Audit progressive rules (AGENTS.md <= 110 target / <= 120 hard cap, scoped YAML frontmatter)
node scripts/harness/audit-rules.mjs

# Run deterministic Antigravity harness hook smoke tests
node scripts/harness/smoke-test-harness.mjs

# Remove build artifacts across all workspaces
pnpm clean
```

### Targeted Workspace Execution

```bash
pnpm turbo typecheck --filter=@newspulse/shared-contracts
pnpm turbo build --filter=@newspulse/render-service...
```

---

## Agent Skills Stack (`.agents/skills/`)

Installed strictly via targeted allowlists (no `--all`). Lockfile: [`skills-lock.json`](skills-lock.json).

- **17 / 18** skills installed (14 allowlisted external + 3 proprietary NewsPulse OS v2.0 skills)
- Startup metadata (`name` + `description`): **6,261 chars (~1,566 tokens, limit < 3,500)**
- Audit anytime with: `node scripts/harness/audit-skills.mjs`

| Skill                                                                                 | Source                                      |
| ------------------------------------------------------------------------------------- | ------------------------------------------- |
| `newspulse-design-system-lock`                                                        | Proprietary (NewsPulse OS v2.0)             |
| `newspulse-bangla-harfbuzz-renderer`                                                  | Proprietary (NewsPulse OS v2.0)             |
| `newspulse-dynamic-pr-adops`                                                          | Proprietary (NewsPulse OS v2.0)             |
| `ui-ux-pro-max`                                                                       | `nextlevelbuilder/ui-ux-pro-max-skill`      |
| `frontend-design`                                                                     | `anthropics/skills`                         |
| `vercel-react-best-practices`, `web-design-guidelines`, `vercel-composition-patterns` | `vercel-labs/agent-skills`                  |
| `next-cache-components-optimizer`                                                     | `vercel/next.js`                            |
| `supabase`, `supabase-postgres-best-practices`                                        | `supabase/agent-skills`                     |
| `playwright-skill`                                                                    | `lackeyjb/playwright-skill`                 |
| `firecrawl-build-scrape`, `firecrawl-build-interact`                                  | `firecrawl/skills`                          |
| `workers-best-practices`, `cf-cli`                                                    | `cloudflare/skills` (Workers & R2 CLI only) |
| `remotion-best-practices`                                                             | `remotion-dev/skills`                       |

> **Plugin Note:** `obra/superpowers` is managed via the Antigravity Agent Marketplace plugin registry (`antigravity-plugins-partners/plugin/superpowers`) rather than unpacked into `.agents/skills/` to keep the skill count and startup token budget within limits.

---

## MCP Servers & Permissions

Workspace MCP servers are declared in [`.agents/mcp_config.json`](.agents/mcp_config.json) (zero hardcoded secrets) with interactive `/mcp` auth steps and recommended `/permissions` policies in [`docs/MCP_SETUP_CHECKLIST.md`](docs/MCP_SETUP_CHECKLIST.md):

- `supabase` — remote Streamable HTTP (`disabledTools` blocks destructive project/branch/notebook deletes)
- `github` — remote Streamable HTTP (`enabledTools` allows read + branch + PR + issue tools only)
- `playwright` — local stdio (`@playwright/mcp@latest --isolated`)
- `context7` — remote Streamable HTTP live docs lookup

---

## Progressive Rules Architecture

- [`AGENTS.md`](AGENTS.md) — concise `always_on` constitution (**61 lines**, target `<= 110` / hard cap `<= 120`) with monorepo map, core commands, Top 8 Non-Negotiable Architectural Laws, and PR Definition of Done.
- Scoped `.agents/rules/*.md` (`trigger: model_decision`):
  - [`01-postgres-rls-pgvector.md`](.agents/rules/01-postgres-rls-pgvector.md)
  - [`02-bangla-render-engine.md`](.agents/rules/02-bangla-render-engine.md)
  - [`03-pr-adops-determinism.md`](.agents/rules/03-pr-adops-determinism.md)
  - [`04-ai-pipeline-safety.md`](.agents/rules/04-ai-pipeline-safety.md)
  - [`05-nextjs-control-plane.md`](.agents/rules/05-nextjs-control-plane.md)
- Validate anytime with: `node scripts/harness/audit-rules.mjs`

---

## Deterministic Harness Hooks (`.agents/hooks.json`)

- **PreToolUse** ([`hook-pre-tool-guard.mjs`](scripts/harness/hook-pre-tool-guard.mjs)): blocks destructive shell commands (`rm -rf`, `git push --force`, `DROP TABLE`/`DROP DATABASE`, `supabase db reset --linked`, `curl/wget | bash`), hardcoded secrets, banned render engines inside `apps/render-service/`, and edits to `*.frozen.test.ts` (unless `HARNESS_ALLOW_TEST_EDIT=1`).
- **PostToolUse** ([`hook-post-tool-check.mjs`](scripts/harness/hook-post-tool-check.mjs)): runs targeted `pnpm turbo typecheck --filter=<pkg>` on `.ts`/`.tsx` edits and static syntax + RLS checks on `.sql` edits.
- **Stop** ([`hook-stop-verify.mjs`](scripts/harness/hook-stop-verify.mjs)): runs `pnpm turbo typecheck` and affected `vitest` suites on modified code files with a hard kill switch at **4 consecutive stop rejections** (`HARNESS_MAX_RETRIES_REACHED`) tracked in `.agents/.hook-state.json`.
- Verify anytime with: `node scripts/harness/smoke-test-harness.mjs` (16/16 checks).

---

## Git Workflow

- Default branch: `main`
- Keep commits small, conventional (`feat:`, `fix:`, `chore:`, `docs:`), and verified with `pnpm turbo typecheck lint`.
- Never bypass `.gitignore` for `.env*` files.
- Update this `README.md` after every major milestone.

---

## Milestone Log

| Date       | Milestone                         | Summary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ---------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-22 | v0.51.0 — CI Fixes & Simple Guide | Fixed GitHub Actions Job 3 (`0007_beta_telemetry_views.sql` illegal nested `MAX(SUM() OVER ())` split into clean 3-stage CTE + unquoted `supabase status -o json` parser in `ci-quality-gate.yml` + `0001-0007` label/runbook sync) and Job 4 (mounted `apps/render-service/tests:ro`, `chmod 777` + `TORTURE_OUT_DIR` for `pwuser`, removed `                                                                                                                                                                                                                                                                                                                                                     |     | true`, fixed `torture-runner.mjs` default output path, uploaded full report + PNGs); added Grade-8 plain-English [`docs/OPERATOR_MANUAL_SIMPLE.md`](docs/OPERATOR_MANUAL_SIMPLE.md) linked from `README.md`. |
| 2026-12-22 | v0.50.0 — Solo Beta Launch Kit    | Added `.env.beta.template` (`$5/day` cap, 35-min cadence, Day 1 `FACEBOOK`/`INSTAGRAM`/`TELEGRAM` only, LinkedIn/X/Remotion OFF), idempotent `scripts/seed-solo-beta.ts` (`--dry-run` verified; 1 brand `auto_publish_tier1_enabled=FALSE`, 8 BD feeds, bKash 60% / City Bank 40% SoV + 24h P1 Flash Takeover), `0007_beta_telemetry_views.sql` (`v_beta_daily_scorecard` `security_invoker=true`, BST daily buckets — sequenced after existing `0005`/`0006`), and `docs/SOLO_BETA_GO_LIVE_PLAYBOOK.md` (14-day Go/No-Go gate).                                                                                                                                                                   |
| 2026-12-21 | v0.49.0 — Chaos Drill Suite (7/7) | Added `scripts/chaos/run-chaos-drills.ts` and generated `docs/CHAOS_DRILL_REPORT.md` proving **7/7 chaos & failure-injection drills PASS**: Tragedy vs P1 Flash (`0` ledger), `নগদের` competitor collision (`6/4` SoV recovery), Emergency Kill Switch (`1.02 ms` < 5s SLA), `50 bps → 5%/15%` hallucination block (`7` mismatches), Portal 403 → Firecrawl fallback + `1` alert, Meta 429 + crash replay (`0` duplicates) + 35-min deferral, and 15-batch pool burst (max `2` contexts, RSS `200.16 → 200.23 MB`).                                                                                                                                                                                |
| 2026-12-21 | v0.48.0 — Security Audit Fixes    | Independent pre-launch audit documented in `docs/SECURITY_AUDIT_REPORT.md` (`0` CRITICAL, `5` HIGH, `2` MEDIUM — all patched & closed with regression tests): LLM delimiter isolation + breakout stripping (`fact-extractor`, `editorial-rewriter`, `fact-auditor`), hardened SVG XSS/XXE/SSRF validator, locked Chromium egress (`file://`, metadata IPs, non-font loopback blocked), RBAC on `/api/ad-ops/svg-validate`, brand check in `publishTokenVersionAction`, and strict OAuth redirect validation.                                                                                                                                                                                       |
| 2026-12-21 | v0.47.0 — Observability & System  | Added scrubbed OTel/Sentry-compatible `telemetry.ts` (`@newspulse/shared-contracts`, wired into `render-service` `onError`, `watchdog.ts`, and `web-dashboard`), proactive 5-min Telegram watchdog (`workers/watchdog.ts`, 6 checks + 30-min anti-flap dedup + BST daytime stall gate), live `/app/system` control plane (queue depths, 1-click DLQ retry, AI/Firecrawl spend gauges, BD feed health, OAuth countdown, Master Pause) + `/api/system/dlq-retry`, and fixed monorepo `@types/react` override in `pnpm-workspace.yaml`. **All 7 workspaces pass build/typecheck/lint/test** (`209` tests incl. `watchdog.test.ts` `4/4`).                                                             |
| 2026-12-21 | v0.46.0 — GitHub Actions CI/CD    | Added `.github/workflows/ci-quality-gate.yml` (5 jobs: harness/static audits, unit + frozen AdOps TDD, ephemeral Supabase RLS/pgvector integration audit, Dockerized 25-case Bangla visual QA artifact upload, Next.js build smoke), `.github/workflows/cd-deploy.yml` (manual/tagged `v*.*.*` only, migration dry-run → GHCR push → SSH deploy with 45s `/health` auto-rollback), and `infra/production/CI_SECRETS.md`. YAML validated with Prettier; `actionlint` absent locally.                                                                                                                                                                                                                |
| 2026-12-21 | v0.45.0 — Prod VPS Deploy Kit     | Added `infra/production/` (`docker-compose.prod.yml` with Caddy 2 TLS + internal-only Redis 7 `noeviction` + HarfBuzz `render-service` 2G + `pipeline-workers` 1.5G, `Caddyfile` locking `render-internal` & Telegram webhook, idempotent Ubuntu 24.04 `vps-bootstrap.sh` with UFW/fail2ban/4GB swapfile/nightly encrypted R2 Redis backup, `DEPLOYMENT_RUNBOOK.md`) and `apps/pipeline-workers/Dockerfile`. `docker compose config` & `bash -n` PASS; zero public Redis ports.                                                                                                                                                                                                                    |
| 2026-12-21 | v0.44.0 — Motion Studio (Phase 2) | Scaffolded `@newspulse/motion-studio` (Remotion `4.0.300`, React `19.1.0`, feature-flagged `ENABLE_MOTION_STUDIO=false`): 3-act `NewsPulseBriefReel` (`1080×1920`, 30fps, shared-contracts tokens/editorial/ad payload, offline local Bangla TTF fonts, `letter-spacing: 0`, top `250px`/bottom `340px` safe zones, animated `highlight_token`, word-by-word captions, PR Sponsor vs Brand Source Outro), `render-reel-worker.ts` (`render-motion-reel`, H.264 `yuv420p` → R2 `renders/reels/...`), `remotion.config.ts`, and Linux HarfBuzz `Dockerfile`. **12/12 Turbo tasks & 5/5 tests PASS**; rendered 10s Bangla sample `out/sample-reel.mp4` (`1.49 MB`, visually verified Act 1/2/3 PNGs). |
| 2026-12-21 | v0.43.0 — Analytics Harvester     | Built `workers/analytics-worker.ts` (`+2h/+24h/+48h` snapshots via decrypted vault tokens: IG with `views`/`impressions` fallback, FB Page insights + summary, LinkedIn `organizationalEntityShareStatistics`, Telegram stats fallback; exact `engagement_rate` `NUMERIC(6,4)` clamped; telemetry-only `ad_delivery_ledger` updates `reach_24h` / `impressions_48h` + `engagement_48h`; `POST_DELETED` handling without DLQ loops) + expand-only migration `0006_post_analytics_status.sql`. **16/16 Turbo tasks & 58/58 pipeline-workers tests PASS**.                                                                                                                                            |
| 2026-12-21 | v0.42.0 — Token Vault & Rotation  | Built native `node:crypto` AES-256-GCM vault (`security/token-vault.ts`, 12-byte random IV, `TOKEN_ENCRYPTION_MASTER_KEY_PREV` zero-downtime rotation, 1-byte tamper rejection), daily 45-day rotation worker (`security/token-rotation-worker.ts`, Meta `fb_exchange_token` + `/debug_token`, LinkedIn refresh, `NEEDS_REAUTH` + pause + Telegram alert `/app/system`), expand-only migration `0005_social_accounts_needs_reauth.sql`, and hardened Pino redaction paths. **16/16 Turbo tasks & 54/54 pipeline-workers tests PASS**.                                                                                                                                                              |
| 2026-12-21 | v0.41.0 — Secondary Publishers    | Built unified `SocialPublisherAdapter` contract (`publishers/types.ts`) & feature-flagged `publishers/registry.ts` routing all 6 platforms (`FACEBOOK`, `INSTAGRAM`, `THREADS`, `TELEGRAM`, `LINKEDIN`, `X`); added `telegram-channel-publisher.ts` (HTML-escaped `<= 1,024c` `sendPhoto`, `https://t.me/{username}/{id}`), `linkedin-publisher.ts` (`urn:li:organization:{id}`, pinned `LinkedIn-Version`, `/rest/images` + `/rest/documents` PDF carousel), and feature-flagged `x-publisher.ts` (`ENABLE_X_PUBLISHER=false`, `<= 280c` tweet). Wired `publish-worker.ts`; **16/16 Turbo tasks & 50/50 pipeline-workers tests PASS**.                                                            |
| 2026-12-21 | v0.40.0 — Meta Graph Publisher    | Built `publishers/meta-publisher.ts` (Facebook Page photo, Instagram single & 4–6 slide ordered carousel 2-step container poller with `ERROR`/`EXPIRED` subcode handling + permalink lookup, optional Threads adapter), `lib/publish-pacer.ts` (Redis 35-min per-brand anti-spam deferral, HTTP `429` & `X-Business-Use-Case-Usage` jittered backoff), and `workers/publish-worker.ts` (idempotency guard, `ad_delivery_ledger` update, `+2h/+24h/+48h` analytics enqueue). **16/16 Turbo tasks & 44/44 pipeline-workers tests PASS**.                                                                                                                                                             |
| 2026-12-21 | v0.39.0 — Playwright E2E & A11y   | Added `apps/web-dashboard/e2e/` (`auth-and-tenant`, `newsroom-keyboard-flow`, `design-studio-rollback`, `adops-kill-switch`, `a11y-audit` with `@axe-core/playwright`) + `playwright.config.ts` & `test:e2e`. Caught & fixed real `4.12:1` WCAG AA contrast issue on `/login` (`text-zinc-500` → `text-zinc-400`); live Next.js run passed (`2` live + `5` auth-gated specs skipped pending local Supabase env, `0` hydration/axe blockers).                                                                                                                                                                                                                                                       |
| 2026-12-21 | v0.38.0 — Telegram Operator Bot   | Built `telegram/operator-bot.ts` (`grammy`, webhook + long-polling, fail-closed `ALLOWED_TELEGRAM_OPERATOR_IDS` allowlist, HMAC-SHA256 `<= 64B` signed inline buttons: idempotent `[Approve & Publish]`, `[Strip Ad & Re-render]`, `[Reject]`, `[Hold 1h]`; commands `/status`, `/pending`, `/pause_all`, `/resume_all`, `/pause_sponsor <client>` dispatching Priority-1 `ad-hot-rerender`). **16/16 Turbo tasks & 37/37 pipeline-workers tests PASS**.                                                                                                                                                                                                                                           |
| 2026-12-20 | v0.37.0 — Proof-of-Performance    | Built `/app/pop-reports` (interactive filters, `tabular-nums` KPI row, immutable `ad_delivery_ledger` proof gallery), UTF-8 BOM formula-safe `GET /api/pop-reports/export-csv`, multi-page A4 landscape Bangla HarfBuzz `POST /api/pop-reports/export-pdf`, and added `POST /v2/render-pdf` to `@newspulse/render-service`. **11/11 Turbo tasks pass** (`render-service` `14/14`, `web-dashboard` `14/14`, `/app/pop-reports` `4.11 kB`).                                                                                                                                                                                                                                                          |
| 2026-12-20 | v0.36.0 — PR Ad-Ops Console       | Built 4-tab `/app/ad-ops` linking `@newspulse/ad-decision-engine` (Advertisers & EN/BN Competitor Firewall Simulator catching Bangla possessives, SVG Creative Kit uploader + `POST /api/ad-ops/svg-validate` blocking `<script>`/`onload=`/SSRF + checking `viewBox`/WCAG `4.5:1`, BST Gantt Flight Calendar with SoV & cap pacing meters, typed-confirm Emergency Pause Kill Switch dispatching Priority-1 `ad-hot-rerender`). `typecheck`, `lint`, `test` (`11/11`), `next build` (`7.72 kB`) PASS.                                                                                                                                                                                             |
| 2026-12-20 | v0.35.0 — Design DNA Studio       | Built `/app/design-studio` (Token Editor bound to `BrandDesignTokensSchema`, live `assertTokenAccessibility()` WCAG AA/AAA publish lock, debounced `450ms` `POST /api/render/preview` proxy to Docker `/v2/preview`, 6-platform preview matrix with stress-test toolbar & safe-zone red guides, immutable semver publishing, JSON diff comparator & 1-click rollback). `typecheck`, `lint`, `test` (`7/7`), and `next build` (`10.6 kB`) PASS.                                                                                                                                                                                                                                                     |
| 2026-12-20 | v0.34.0 — Newsroom Hub            | Built 3-pane `/app/newsroom` (Supabase Realtime on `generated_posts`, risk-tiered queue tabs, tabbed R2 preview + carousel slider + safe-zone overlay, inline Quick Edit & `POST /api/posts/[id]/rerender`, one-click Strip Ad override, side-by-side Bangla/ASCII numeric diff table, clickable source links, Ad Decision Trace accordion, `J/K/A/R/S/?` shortcuts + 5s Undo toast, Approve/Reject Server Actions). `typecheck`, `lint`, `test` (`4/4`), and `next build` PASS.                                                                                                                                                                                                                   |
| 2026-12-20 | v0.33.0 — Web Dashboard Shell     | Scaffolded `apps/web-dashboard` (Next.js `15.5.31`, React 19, Tailwind CSS v4 obsidian theme, `@supabase/ssr` edge middleware + login/magic-link, `React.cache` `getActiveOrgContext()`, parallel badge counts, collapsible sidebar, Org/Brand switcher, live BST clock, `Cmd/Ctrl+K` Command Palette, 5 RSC studio routes shipping `142 B` route JS each). `typecheck`, `lint`, `test` (`2/2`), and `next build` PASS.                                                                                                                                                                                                                                                                            |
| 2026-12-20 | v0.32.0 — Stage 4 Orchestrator    | Built `lib/visual-waterfall.ts` (4-tier copyright-safe asset waterfall, news-portal scrape ban, `{0.5, 0.35}` focal default, Tier 4 typographic mode) and `workers/render-orchestrator-worker.ts` (links `@newspulse/ad-decision-engine`, strict `RenderBatchV2`, `POST /v2/render-batch`, immutable `ad_delivery_ledger`, `AUTO_APPROVED` publish gating). **16/16 Turbo tasks & 32/32 tests PASS**; live Docker E2E: sponsored `3/3` ledger (`327ms/card`), tragedy `0/3` ledger (`129ms/card`).                                                                                                                                                                                                 |
| 2026-12-20 | v0.31.0 — 3-Tier Risk Gate        | Built `lib/risk-gate.ts` (deterministic `TIER_3_MANDATORY_HITL` / `TIER_2_SOFT_REVIEW` / `TIER_1_AUTO` classifier, unconditional tragedy `sponsor_safe=false` lock, legal/communal/political & uncorroborated central-bank gates, First-Flight PR sign-off, Week 1 beta `PENDING` hold) and integrated into `workers/fact-audit-worker.ts` with immediate Telegram alert callback and `resolve-visual-and-render` enqueue. **29/29 tests PASS**.                                                                                                                                                                                                                                                   |
| 2026-12-20 | v0.30.0 — Stage 3.5 Fact Audit    | Built `lib/numeric-guard.ts` (Pass A Bangla↔ASCII numeral & unit normalizer, exact value/unit/currency checks, unattributed quote detector), `prompts/fact-auditor.ts` (Pass B zero-memory adversarial sub-editor LLM `temperature: 0`, legal/defamation & tragedy flags), and `workers/fact-audit-worker.ts` (combined `FactAuditResultSchema`, `>= 0.995` fidelity, single auto-repair pass, hard `TIER_3_MANDATORY_HITL` fallback). **24/24 tests PASS**.                                                                                                                                                                                                                                       |
| 2026-12-20 | v0.29.0 — Stage 3 Editorial       | Built `prompts/editorial-rewriter.ts` (design-system-locked `gemini-2.5-pro` prompt, structured JSON schema, `EditorialPayloadSchema.strict()`, `<=28c` kicker, `<=11w BN / <=13w EN` headline, `<=18c` highlight, `2` bullets, optional `4` slides, emoji/font/CSS/hex/source guards) and `workers/editorial-worker.ts` (max `2` repair retries, `PENDING` draft save, idempotent `fact-audit-and-risk` enqueue, multi-brand fan-out). **19/19 tests PASS**.                                                                                                                                                                                                                                      |
| 2026-12-20 | v0.28.0 — Stage 2 Clustering      | Built `lib/embeddings.ts` (L2-normalized `768`-dim Gemini `text-embedding-004` over `title + 1,200 chars` NFC + running-mean centroid + budget gate), `lib/fact-extractor.ts` (strict Zod `gemini-2.0-flash` extractor, `mergeClusterFacts`, `formatCombinedSourceCredit`), and `workers/cluster-worker.ts` (`match_story_cluster` `0.15`/`36h`, default-closed `sponsor_safe=false`, primary `>= 0.90` or `article_count >= 2` editorial trigger). **13/13 tests PASS**.                                                                                                                                                                                                                          |
| 2026-12-20 | v0.27.0 — Stage 1 Ingestion       | Built `workers/ingest-worker.ts` (3-tier RSS ETag/304 → Cheerio+Readability → Firecrawl `/v1/scrape` with budget gate, URL canonicalization + SHA-256 `url_hash`, strict text-only zero-image hygiene, Unicode NFC Bangla, `>= 3` failure alert, `cluster-articles` enqueue). 11/11 tests PASS; live dry-run on Prothom Alo (`78/78`), Daily Star (`10` seen, caught XML object quirk), TBS (`10/10`) with `imgLeaked=false` & `allNFC=true`.                                                                                                                                                                                                                                                      |
| 2026-12-20 | v0.26.0 — BullMQ Foundation       | Built `apps/pipeline-workers` (`bullmq`, `ioredis`, `pino`): 9 typed queues (`registry.ts`, 35-min brand anti-spam, `+2h/+24h/+48h` analytics, priority 1 kill, DLQ routing), SHA-256 `makeJobId()` (colon-free), BST-keyed atomic `CostCircuitBreaker` (`INCRBYFLOAT` + 48h TTL, 80% warn / 100% trip & pause), redacted Pino JSON logger, and graceful `SIGINT`/`SIGTERM` shutdown. 6/6 tests PASS + live Redis 7 (`noeviction`) `SIGTERM` exit `0`.                                                                                                                                                                                                                                             |
| 2026-12-20 | v0.25.0 — AdOps 100% GREEN        | Implemented Step 6 (`ad-payload-builder.ts` integrating `@newspulse/design-tokens` `selectHarmonizedSponsorSvg()`, platform slot heights, `CAROUSEL_OUTRO`, `< 5ms` `resolveAdForTarget()`; `hot-rerender-planner.ts` covering `EMERGENCY_SPONSOR_KILL` priority 1, `CREATIVE_KIT_UPDATED`, `FLIGHT_ACTIVATED`/`PAUSED`). **32/32 frozen TDD tests GREEN (0 edits) + 49/49 package tests PASS**, zero `Math.random()`.                                                                                                                                                                                                                                                                             |
| 2026-12-20 | v0.24.0 — AdOps Step 5            | Implemented `sov-rotator.ts` (priority tier grouping + 7-day rolling deficit SoV rotation, `1e-9` tolerance, `null` → oldest `last_served_at` → `flight.id ASC` tie-break, zero `Math.random()`) and `db-ad-resolver.ts` (Supabase repository adapter + atomic `reserve_ad_flight_slot` RPC); **30/30 Step 1–5 frozen tests GREEN** (100-post 60/40 deterministic) + 13/13 unit tests PASS (Step 6 `2/2` remains RED for P25).                                                                                                                                                                                                                                                                     |
| 2026-12-20 | v0.23.0 — AdOps Step 4            | Implemented `competitor-firewall.ts` (`normalizeForCollisionMatch`, boundary-safe EN `\b` + BN possessive/case suffixes, `canonical_headline`/`extracted_entities[]`/`merged_facts_jsonb` scanning, structured `blockedFlights` audit trail) + `competitor-firewall.unit.test.ts`; **27/27 Step 1–4 frozen tests GREEN** + 10/10 unit tests PASS, zero edits to `.frozen.test.ts` (Steps 5–6 remain RED for P24).                                                                                                                                                                                                                                                                                  |
| 2026-12-20 | v0.22.0 — AdOps Steps 1–3         | Implemented `tragedy-gate.ts` (Unicode NFC + ZWJ/ZWNJ/BOM stripping, audited bilingual crisis denylists, default-closed `>= 0.90` gate) and `eligibility-filter.ts` (`Intl.DateTimeFormat` `Asia/Dhaka` BST boundaries, caps, brand/platform/category targeting, structured diagnostics); **22/22 Step 1–3 frozen tests GREEN**, 5/5 unit tests PASS, zero edits to `.frozen.test.ts` (Steps 4–6 remain RED for P23).                                                                                                                                                                                                                                                                              |
| 2026-12-20 | v0.21.0 — AdOps Frozen TDD        | Authored RED-phase typed contract stubs (`src/index.ts`) and hook-locked `tests/ad-decision-engine.frozen.test.ts` covering all 6 deterministic PR AdOps steps (tragedy gate, BST caps, targeting, bilingual competitor firewall, Priority + 100-post 60/40 SoV deficit rotation, luminance SVG & draft hot-re-render diff). Build/typecheck/lint/format PASS; **32/32 tests intentionally RED**.                                                                                                                                                                                                                                                                                                  |
| 2026-12-20 | v0.20.0 — 25-Case Bangla QA       | Built `bangla-25-cases.json`, `torture-runner.mjs`, `bangla-torture-suite.test.ts`, and `test:visual` HTML gallery (`test-results/bangla-visual-report.html`); caught & fixed `about:blank` CORS font loading (`Access-Control-Allow-Origin: *` + localhost HTTP font serving in `server.ts`) and `6px` Bangla descender padding across all 6 adapters. **25/25 PASSED inside Docker** (`Hind Siliguri` + `Noto Sans Bengali` loaded, zero clip/overlap/tragedy leaks).                                                                                                                                                                                                                            |
| 2026-12-20 | v0.19.0 — Render API & R2         | Built `r2-uploader.ts` (`@aws-sdk/client-s3` Cloudflare R2 + `STORAGE_DRIVER=local`, deterministic immutable keys), `render-batch.ts` (Zod-validated fan-out, JPEG q=92 2× supersampled, carousel slides, LinkedIn `page.pdf()`, telemetry), Fastify `server.ts` (`X-Internal-Service-Key`, `/health`, `/v2/render-batch`, `/v2/preview`), updated multi-stage `Dockerfile`; 14/14 unit tests & live Docker 3-platform E2E passed (`376ms/card` avg).                                                                                                                                                                                                                                              |
| 2026-12-20 | v0.18.0 — X/Story/TG/Registry     | Built `x-split-pane-16-9.ts` (`1600×900` 60/40 split, `84px` left-only ad slot), `story-vertical-9-16.ts` (`1080×1920`, top `250px`/bottom `340px` dead-zone guards, `88px` floating pill at `bottom: 360px`), `telegram-card-16-9.ts` (`1280×720`, WCAG AAA `>= 7.0:1`, `80px` footer), and exhaustive `8/8` `ADAPTER_REGISTRY` (`adapters/index.ts`); 27/27 unit tests & 7/7 Docker Playwright bbox proofs passed (`414ms–2,092ms/card`).                                                                                                                                                                                                                                                        |
| 2026-12-20 | v0.17.0 — FB & LI Adapters        | Built `fb-feed-and-breaking.ts` (`fb_feed_4_5_v2` `1080×1350`, `fb_breaking_1_1_v2` `1080×1080`, daylight scrim, bilingual ribbons, `44px` Bangla floor, `সূত্র:` footer, `112px` `rgba(accent, 0.12)` PR strip) and `li-editorial-paper-4-5.ts` (`li_editorial_paper_4_5_v2` `1200×1500` ivory `#F7F6F2` paper + PDF deck, auto `logo_on_light_svg_url`, `72px` header pill / `92px` footer); 23/23 unit tests & 8/8 Docker proofs passed (`662ms–1,719ms/card`).                                                                                                                                                                                                                                   |
| 2026-12-20 | v0.16.0 — IG 4:5 Adapters         | Built `base-shell.ts` (CSS Grid ad-track reflow + SVG grain + 5-stop scrim + safe-zone QA overlay), `ig-magazine-4-5.ts` (`ig_magazine_4_5_v2`, cover + pure typographic fallback + 116px PR track), and `ig-carousel-4-5.ts` (`ig_carousel_4_5_v2`, 4–6 slides + `CAROUSEL_OUTRO`), plus `render-p16-proofs.mjs`; 16/16 unit tests and 8/8 live Docker PNG proofs passed (`543ms–1,847ms/card`, visually inspected).                                                                                                                                                                                                                                                                              |
| 2026-12-20 | v0.15.0 — Pool & Text Fitter      | Built `ChromiumBrowserPool` (max 2 concurrent contexts, `deviceScaleFactor: 2.0`, egress blocking, graceful 200-render/1024MB recycle) & `FIT_TEXT_SCRIPT` (`letter-spacing: 0`, `[1.18, 1.32]` line-height, hard `TypographyOverflowError`); 7/7 Dockerized integration checks passed (50 Retina PNGs, RSS `83.71MB → 89.05MB`).                                                                                                                                                                                                                                                                                                                                                                  |
| 2026-12-20 | v0.14.0 — Render Docker Base      | Built multi-stage `apps/render-service/Dockerfile` (`mcr.microsoft.com/playwright:v1.50.0-noble`, `libharfbuzz0b`, `libpango-1.0-0`, `fontconfig`, `fonts-lohit-beng-bengali`, non-root `pwuser`), bundled 18 SHA-256 verified TTF fonts (`Hind Siliguri`, `Noto Sans Bengali`, `Anek Bangla`, `Plus Jakarta Sans`, `Newsreader`, `Space Grotesk`), wired `init: true`/`shm_size: 1gb`/`mem_limit: 1.5g`; live `fc-list :lang=bn` and `GET /health` verified.                                                                                                                                                                                                                                      |
| 2026-12-20 | v0.13.0 — Design Tokens           | Built `@newspulse/design-tokens` via TDD (`compiler.ts`, `contrast.ts`, offline SVG grain, `business-pulse-bd` `v2.4.0` + light editorial preset, WCAG 2.1 AA/AAA checks, sponsor SVG selector; 10/10 tests passing with inline CSS snapshot).                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 2026-12-20 | v0.12.0 — DB Live Test Suite      | Added non-mocked `tests/db-security-and-perf.test.ts` (29/29 passing against live local Supabase PG17): cross-tenant RLS audit, `ad_delivery_ledger` immutability, HNSW 1k/200cl (`p50=4.11ms`, `p95=4.85ms`, `max=5.77ms`), 20-way concurrent cap (`5/5` exact `EXHAUSTED`).                                                                                                                                                                                                                                                                                                                                                                                                                      |
| 2026-12-20 | v0.11.0 — RLS, pg_cron & Seed     | Authored `0004_rls_security_and_cron.sql` (`FORCE RLS` 18/18, RBAC helpers, `social_accounts_public` view, 2 active `pg_cron` jobs), BD `seed.sql` (2 orgs, `v2.4.0` tokens, 8 sources, bKash/GP 60/40 + Flash), live 5/5 RLS pentest passed, generated `database.types.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-12-20 | v0.10.0 — Dynamic PR Ad-Ops       | Authored `0003_dynamic_pr_adops.sql` (5 RLS tables, GIN/partial indexes, immutable `ad_delivery_ledger` triggers, `FOR UPDATE` `reserve_ad_flight_slot` RPC); live PG17 verified (18/18 RLS, 6/6 trigger/cap tests passed).                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| 2026-12-20 | v0.9.1 — Live Infra Verified      | Installed Docker Desktop `29.10.2` + `supabase@3.7.0`; updated `config.toml` (`[local_smtp]`, `major_version = 17`); verified Redis 7 (`healthy`, `PONG`, AOF, `noeviction`), `supabase db reset` (13/13 RLS tables), and HNSW `Index Scan` (`0.254 ms`).                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 2026-12-20 | v0.9.0 — Pipeline & pgvector      | Authored `0002_news_pipeline_pgvector.sql` (7 RLS tables, `vector(768)` HNSW cosine indexes `m=16/ef_construction=64`, default-closed safety constraint, `match_story_cluster` RPC) + `verify_0002_hnsw_explain.sql`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 2026-12-20 | v0.8.0 — Core DB & Infra          | Added `docker-compose.yml` (Redis 7 AOF `noeviction` + placeholder `render-service`), Supabase PostgreSQL 16 config, and `0001_core_multitenant_foundation.sql` (6 RLS tables, partial unique active token index).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 2026-12-20 | v0.7.0 — Shared Contracts         | Implemented strict Zod v3 schemas in `@newspulse/shared-contracts` via TDD (34/34 tests, 100% statements/branches/functions/lines coverage).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-12-20 | v0.6.0 — Harness Hooks            | Added `.agents/hooks.json`, `hook-pre-tool-guard.mjs`, `hook-post-tool-check.mjs`, `hook-stop-verify.mjs`, and `smoke-test-harness.mjs` (16/16 passing).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 2026-12-20 | v0.5.0 — Progressive Rules        | Added root `AGENTS.md` (61 lines), 5 scoped `model_decision` rules in `.agents/rules/`, and `scripts/harness/audit-rules.mjs`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 2026-12-20 | v0.4.0 — MCP Config & Policy      | Added `.agents/mcp_config.json` (`supabase`, `github`, `playwright`, `context7` with zero hardcoded secrets) and `docs/MCP_SETUP_CHECKLIST.md`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2026-12-20 | v0.3.0 — Proprietary Skills       | Added `newspulse-design-system-lock`, `newspulse-bangla-harfbuzz-renderer`, and `newspulse-dynamic-pr-adops`; updated `audit-skills.mjs` (17/18, ~1,566 tokens).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| 2026-12-20 | v0.2.0 — Antigravity Skills       | Installed 14 allowlisted skills into `.agents/skills/`, added `skills-lock.json` and `scripts/harness/audit-skills.mjs` (~1,268 startup tokens, 14/15 pre-custom).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 2026-12-20 | v0.1.0 — Monorepo Foundation      | Initialized `pnpm` + Turborepo monorepo, exact v2.0 directory skeleton, strict TS/ESLint/Prettier/Vitest configs, `.env.example`, and `main` branch.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
