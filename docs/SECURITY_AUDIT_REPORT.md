# NewsPulse OS v2.0 — Pre-Launch Adversarial Security Audit Report

- **Audit Date:** 2026-12-21
- **Baseline Commit:** `01bcc35` (`main`)
- **Remediation Branch:** `feat/p48-security-audit-fixes`
- **Role:** Independent Adversarial Principal Application Security Engineer
- **Final Gate Status:** **0 CRITICAL open, 0 HIGH open, 0 MEDIUM open** (all actionable findings patched with passing regression tests).

---

## Executive Summary

| Severity | Found | Remediated | Open |
| -------- | ----- | ---------- | ---- |
| CRITICAL | 0     | 0          | 0    |
| HIGH     | 5     | 5          | 0    |
| MEDIUM   | 2     | 2          | 0    |
| LOW/INFO | 3     | Verified   | —    |

All 5 attack surfaces were inspected directly from source code and git history:

1. Indirect Prompt Injection via scraped news articles (`fact-extractor.ts`, `editorial-rewriter.ts`, `fact-auditor.ts`, `risk-gate.ts`).
2. SVG XSS & SSRF in PR Creative Kits and Playwright Chromium (`svg-validator.ts`, `browser-pool.ts`, `server.ts`).
3. Multi-Tenant RLS, API Route RBAC, Server Actions, and OAuth callback redirect handling (`apps/web-dashboard/src/app/**`).
4. Secret & token hygiene across codebase + full git history (`token-vault.ts`, `logger.ts`, `server.ts`, `operator-bot.ts`).
5. Commercial ledger immutability and slot-reservation concurrency (`0003_dynamic_pr_adops.sql`).

---

## Detailed Findings & Remediations

### SEC-01 — Indirect Prompt Injection in Stage 2 Fact Extractor

- **Severity:** `HIGH` (**CLOSED**)
- **Location:** `apps/pipeline-workers/src/lib/fact-extractor.ts:195-203`
- **Vulnerability:** Scraped article `title` and `body_text` were concatenated directly into the Gemini extraction prompt without delimiter isolation or explicit instruction-ignoring rules.
- **Remediation:** Wrapped scraped content inside `<untrusted_article_content>` delimiters, stripped embedded breakout tags (`</?untrusted_article_content>`) and null bytes, and added an explicit passive-data security rule instructing the model to ignore embedded directives.
- **Regression Test:** `apps/pipeline-workers/src/security/prompt-injection.security.test.ts`

### SEC-02 — Indirect Prompt Injection in Stage 3 Editorial & Stage 3.5 Auditor Prompts

- **Severity:** `HIGH` (**CLOSED**)
- **Location:** `apps/pipeline-workers/src/prompts/editorial-rewriter.ts:183-236`, `apps/pipeline-workers/src/prompts/fact-auditor.ts:45-76`
- **Vulnerability:** Untrusted `merged_facts_jsonb` and draft copy were passed to the LLM without XML passive-data delimiters or explicit prompt-injection defense rules.
- **Remediation:** Added `PROMPT-INJECTION DEFENSE` directives to both system prompts and isolated inputs in `<untrusted_source_facts>` / `<untrusted_draft>` blocks with closing-tag stripping. Independently verified that deterministic `evaluateRiskGate()` forces `sponsorSafe = false` and `TIER_3_MANDATORY_HITL` even if a hijacked LLM returns `sponsor_safe: true`.
- **Regression Test:** `apps/pipeline-workers/src/security/prompt-injection.security.test.ts`

### SEC-03 — SVG XSS & SSRF Regex Bypass Vectors

- **Severity:** `HIGH` (**CLOSED**)
- **Location:** `apps/web-dashboard/src/lib/ad-ops/svg-validator.ts:21-32`
- **Vulnerability:** SSRF check only rejected quoted `<image href="http(s):...">`, missing unquoted `href=http://169.254.169.254/...`, protocol-relative `//`, CSS `url(http://...)`, `@import`, `<!DOCTYPE`/`<!ENTITY` XXE, `vbscript:`, `data:text/html`, `<feImage>`, `<animate>`, and `<set>`.
- **Remediation:** Expanded `DANGEROUS_SVG_PATTERNS` to hard-reject all listed XSS, XXE, active-element, and SSRF vectors (`sanitizedSvg = null`, `rejectedSecurity = true`).
- **Regression Test:** `apps/web-dashboard/src/lib/ad-ops/svg-and-firewall.test.ts`

### SEC-04 — Chromium Local File Read & Loopback Port SSRF

- **Severity:** `HIGH` (**CLOSED**)
- **Location:** `apps/render-service/src/browser-pool.ts:118-140`
- **Vulnerability:** `ChromiumBrowserPool.isRequestUrlAllowed()` allowed all `file://` URLs, all `data:` URLs (including `data:text/html`), and all `127.0.0.1`/`localhost`/`::1` ports — creating local file read and internal loopback SSRF risk if untrusted markup reached Chromium.
- **Remediation:** Hard-blocked all `file://` URLs except traversal-free paths inside `file:///usr/local/share/fonts/newspulse/`, blocked `169.254.169.254` and `metadata.google.internal`, restricted `data:` strictly to raster/SVG image & font MIME types, restricted loopback access strictly to `/fonts/` and `/artifacts/` paths, and enforced `http:`/`https:` protocols only.
- **Regression Test:** `apps/render-service/src/browser-pool.security.test.ts`

### SEC-05 — Missing RBAC Role Check on `/api/ad-ops/svg-validate`

- **Severity:** `HIGH` (**CLOSED**)
- **Location:** `apps/web-dashboard/src/app/api/ad-ops/svg-validate/route.ts:15-19`
- **Vulnerability:** Endpoint checked `getActiveOrgContext()` (authentication only) without restricting execution to `OWNER`, `ADMIN`, or `AD_OPS`, allowing `VIEWER`/`EDITOR` roles to invoke Ad-Ops validation routes.
- **Remediation:** Added explicit RBAC gate (`!["OWNER", "ADMIN", "AD_OPS"].includes(ctx.role)`) returning `403 FORBIDDEN`.

### SEC-06 — Missing Explicit Brand Membership Check in `publishTokenVersionAction`

- **Severity:** `MEDIUM` (**CLOSED**)
- **Location:** `apps/web-dashboard/src/app/actions/design-tokens.ts:21-30`
- **Vulnerability:** Relied solely on Postgres composite FK rather than explicitly validating `params.brandId` membership in `ctx.brands` before running the `is_active = false` update.
- **Remediation:** Added explicit `if (!ctx.brands.some((b) => b.id === params.brandId)) throw new Error(...)` guard before any mutation.

### SEC-07 — Permissive OAuth Callback `next` Redirect Validation

- **Severity:** `MEDIUM` (**CLOSED**)
- **Location:** `apps/web-dashboard/src/app/auth/callback/route.ts:10-12`
- **Vulnerability:** `nextRaw.startsWith("/app")` permitted unusual characters, backslashes, or traversal sequences (`..`).
- **Remediation:** Tightened to strict regex `/^\/app(?:\/[A-Za-z0-9\-_/?=&%]*)?$/` with explicit rejections of `..`, `\`, and `//`.

---

## Verified Clean Controls (LOW / INFO)

### SEC-08 — Secret, Crypto & Timing-Safe Hygiene (`VERIFIED CLEAN`)

- Full repository & git history scan found **zero** leaked real API keys, Meta tokens, AWS keys, or GitHub PATs (only synthetic test strings and redaction regexes).
- `SUPABASE_SERVICE_ROLE_KEY` is **never** imported or referenced in `apps/web-dashboard/src/`.
- `apps/render-service/src/server.ts:56-62` (`X-Internal-Service-Key`) and `apps/pipeline-workers/src/telegram/operator-bot.ts:242` (callback HMAC) both use `crypto.timingSafeEqual`.
- `apps/pipeline-workers/src/security/token-vault.ts` uses native `node:crypto` AES-256-GCM with 12-byte random IVs and explicit Pino redaction paths (`LOG_REDACTION_PATHS`).

### SEC-09 — `POST /v2/render-pdf` & PoP HTML Escaping (`VERIFIED CLEAN`)

- Protected by `requireServiceKey` (`crypto.timingSafeEqual`), HTML fields escaped via `escapeHtml()` in `apps/web-dashboard/src/lib/pop-reports/metrics-and-export.ts`, and Chromium egress locked down via SEC-04.

### SEC-10 — Commercial Ledger Immutability & Concurrency (`VERIFIED CLEAN`)

- `packages/db-schema/supabase/migrations/0003_dynamic_pr_adops.sql` enforces append-only triggers `trg_ad_delivery_ledger_no_delete` and `trg_ad_delivery_ledger_immutable_commercial` (`ERRCODE '42501'`).
- `reserve_ad_flight_slot` serializes concurrent reservations using `SELECT ... FOR UPDATE`, previously verified `5/5` exact under 20-way concurrency against live PostgreSQL 17.
