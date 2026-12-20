# NewsPulse OS v2.0 — Engineering Constitution

Always-on concise rules for every agent and operator working in this monorepo. Deep domain rules live in `.agents/rules/*.md` and `.agents/skills/*/SKILL.md`.

## Monorepo Layout

```text
apps/
  web-dashboard/      # @newspulse/web-dashboard (Next.js 15/16 control plane)
  render-service/     # @newspulse/render-service (Dockerized Playwright/HarfBuzz)
  pipeline-workers/   # @newspulse/pipeline-workers (BullMQ TypeScript workers)
  motion-studio/      # @newspulse/motion-studio (Phase 2 Remotion worker)
packages/
  design-tokens/      # @newspulse/design-tokens (versioned brand_design_tokens)
  ad-decision-engine/ # @newspulse/ad-decision-engine (pure deterministic AdOps)
  db-schema/          # @newspulse/db-schema (Supabase/Postgres schema & migrate)
  shared-contracts/   # @newspulse/shared-contracts (Zod single source of truth)
scripts/harness/      # Automated audits & verification scripts
.agents/              # skills/, rules/, hooks/, mcp_config.json
```

## Core Commands

```bash
pnpm turbo typecheck                                  # Strict TS check across all workspaces
pnpm turbo test                                       # Unit & contract tests across workspaces
pnpm turbo lint                                       # ESLint (--max-warnings=0) across workspaces
pnpm --filter @newspulse/render-service test:visual   # Visual regression suite (render-service)
pnpm db:migrate                                       # Execute database migrations
node scripts/harness/audit-skills.mjs                 # Verify skill frontmatter & token budget
node scripts/harness/audit-rules.mjs                  # Verify AGENTS.md & .agents/rules/*
```

## Top 8 Non-Negotiable Architectural Laws

1. **Multi-tenant `org_id` RLS everywhere:** Every tenant-scoped Postgres table MUST enable Row Level Security (`ENABLE ROW LEVEL SECURITY`) with explicit `org_id` policies. Never expose `SUPABASE_SERVICE_ROLE_KEY` to client bundles.
2. **Zod contracts are the single source of truth:** Define cross-service payloads, API DTOs, LLM outputs, and adapter specs in `packages/shared-contracts` using Zod. Never duplicate hand-rolled interfaces across workspaces.
3. **Zero CSS/hex from editorial LLMs:** Editorial LLMs output strictly Zod-validated semantic JSON. Never accept CSS, inline styles, Tailwind classes, hex codes, font sizes, or coordinates from an LLM. All visual properties come from versioned `brand_design_tokens`.
4. **Dockerized Linux HarfBuzz only for Bangla:** Render Bangla/bilingual cards strictly via Dockerized Debian/Ubuntu Playwright Chromium (`libharfbuzz0b`, `libpango-1.0-0`, `fontconfig`) with locally bundled fonts and `letter-spacing: 0`. Ban Satori, `node-canvas`, Sharp `<text>`, Pillow without `libraqm`, and AI image generators for text overlays.
5. **Default-closed Tragedy Ad-Blocker:** Sponsorship gating fails closed on any error, timeout, missing signal, bilingual denylist match, or classifier `confidence < 0.90`. Zero sponsor override flags may bypass safety gating.
6. **Zero scraped copyrighted news images:** Never scrape, hotlink, or republish copyrighted third-party news photography. Use licensed feeds, verified press-release media with rights metadata, or owned/original visuals only.
7. **Never weaken existing test assertions:** Do not skip, delete, loosen matchers, or modify frozen TDD/regression expectations to make a build green. Fix the implementation or stop and escalate.
8. **Always use git worktrees + `/plan` before coding:** Draft an explicit plan (`/plan`) before non-trivial implementation, and isolate concurrent or risky feature work in dedicated `git worktree` branches so `main` stays clean and deployable.

## Conventions

- TypeScript baseline (`tsconfig.base.json`): `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitReturns`, `verbatimModuleSyntax`.
- Time boundaries: Store `TIMESTAMPTZ` in UTC; evaluate daily pacing, caps, and editorial schedules strictly in `Asia/Dhaka` (BST, UTC+6).
- Secrets: Never commit `.env*` (except `.env.example`), PATs, or API keys.

## Mandatory Definition of Done (Every PR)

- [ ] Scope matches approved plan; zero unrelated refactors or leftover debug artifacts.
- [ ] All 8 Architectural Laws above satisfied (plus matching scoped `.agents/rules/*.md`).
- [ ] `pnpm turbo typecheck lint` passes with **zero warnings and zero errors**.
- [ ] `pnpm turbo test` passes with **zero weakened or skipped assertions**.
- [ ] Visual/template changes pass `pnpm --filter @newspulse/render-service test:visual`.
- [ ] Schema/migration changes pass RLS + expand-and-contract review (`01-postgres-rls-pgvector.md`).
- [ ] `node scripts/harness/audit-skills.mjs` and `node scripts/harness/audit-rules.mjs` pass if `.agents/` or `AGENTS.md` changed.
- [ ] `README.md` Milestone Log updated for any major feature or architectural milestone.
- [ ] Zero secrets in `git diff`; clean conventional commit pushed to GitHub.
