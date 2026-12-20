# MCP Setup & Permissions Checklist (NewsPulse OS v2.0)

Workspace MCP configuration lives at [`.agents/mcp_config.json`](../.agents/mcp_config.json) with **zero hardcoded secrets**. All remote servers use Streamable HTTP (`serverUrl` + `headers`); local browser debugging runs via stdio (`command` + `args` + `env`).

> **Schema & Loading Note:** Current Antigravity builds accept both `url` and `serverUrl` for Streamable HTTP endpoints; `.agents/mcp_config.json` uses `serverUrl` explicitly. If your Antigravity desktop/CLI build loads MCP servers strictly from `~/.gemini/config/mcp_config.json` (global scope), copy or merge the `mcpServers` entries into `~/.gemini/config/mcp_config.json` without committing tokens.

---

## 1. Environment Variables (Set Outside Git)

Export these variables in your OS shell profile or local secret store (never commit values into `.agents/mcp_config.json` or `.env`):

| Variable                | Server     | Purpose / Recommended Scope                                                                                                    |
| ----------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `SUPABASE_ACCESS_TOKEN` | `supabase` | Supabase Personal Access Token (PAT) — or complete interactive OAuth via `/mcp`                                                |
| `GITHUB_MCP_PAT`        | `github`   | Fine-grained GitHub PAT scoped to `nafizalzawad/NewsPulse-OS` (`contents: read`, `pull_requests: write`, `issues: read/write`) |
| `CONTEXT7_API_KEY`      | `context7` | Optional free API key from <https://context7.com/dashboard> for higher rate limits                                             |

### Windows PowerShell (Current Session Only)

```powershell
$env:SUPABASE_ACCESS_TOKEN = "<your-supabase-pat>"
$env:GITHUB_MCP_PAT        = "<your-github-fine-grained-pat>"
$env:CONTEXT7_API_KEY      = "<your-context7-api-key>"
```

### Linux / macOS (`bash` / `zsh`)

```bash
export SUPABASE_ACCESS_TOKEN="<your-supabase-pat>"
export GITHUB_MCP_PAT="<your-github-fine-grained-pat>"
export CONTEXT7_API_KEY="<your-context7-api-key>"
```

> **Optional Local Fallback for Context7 (no API key):** Swap the `context7` entry to stdio:
> `{"command": "npx", "args": ["-y", "@upstash/context7-mcp"], "env": {}}`

---

## 2. Interactive `/mcp` Authentication & Verification Commands

Inside Antigravity CLI, run these commands in order:

```text
# 1. Inspect configured servers and connection health
/mcp

# 2. Authenticate remote servers (triggers OAuth or verifies header env var)
/mcp auth supabase
/mcp auth github
/mcp auth context7

# 3. Verify exposed tools match allowlist / denylist (context budget check)
/mcp list
/mcp tools supabase
/mcp tools github
/mcp tools playwright
/mcp tools context7

# 4. Restart a server after exporting env vars or updating mcp_config.json
/mcp reload
```

### Verification Checklist

- [ ] `supabase` connects with `features=database,debugging,development,docs,branching` and destructive tools (`create_project`, `pause_project`, `restore_project`, `delete_branch`, `reset_branch`, `delete_notebook`) are hidden via `disabledTools`.
- [ ] `github` exposes only the 16 read + branch + PR + issue tools listed in `enabledTools` (no merge, delete, repo-admin, or secrets tools).
- [ ] `playwright` spawns `@playwright/mcp@latest --isolated` cleanly over stdio without reading personal browser profiles.
- [ ] `context7` resolves current docs for Next.js 15/16, Supabase, BullMQ, Playwright, and Remotion.
- [ ] Zero raw tokens appear in `git diff` or `.agents/mcp_config.json`.

---

## 3. Recommended `/permissions` Policy

Apply this defense-in-depth policy inside Antigravity CLI so routine local development stays fast while irreversible actions require explicit confirmation or are hard-blocked.

### Sandbox Mode

```text
/permissions sandbox proceed-in-sandbox
```

### Deny Rules (Hard-Blocked — Never Allowed)

```text
/permissions deny "shell(rm -rf /)"
/permissions deny "shell(git push --force)"
/permissions deny "shell(supabase db reset --linked)"
/permissions deny "shell(*DROP DATABASE*)"
```

### Ask Rules (Explicit Human Approval Required)

```text
# Production deployments
/permissions ask "shell(*deploy*--prod*)"
/permissions ask "shell(*cf deploy*)"
/permissions ask "shell(*wrangler deploy*)"
/permissions ask "shell(*vercel --prod*)"

# Remote Git pushes
/permissions ask "shell(git push*)"

# Database schema migrations via MCP
/permissions ask "mcp(supabase/apply_migration)"
```

### Summary Matrix

| Tier                  | Policy / Targets                                                                                                                             |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **Allow (sandboxed)** | `proceed-in-sandbox` — builds, typechecks, lint, unit tests, local Playwright inspection, Context7 doc lookups, read-only SQL/GitHub queries |
| **Ask (confirm)**     | Any production deployment, `git push`, `mcp(supabase/apply_migration)`                                                                       |
| **Deny (blocked)**    | `rm -rf /`, `git push --force`, `supabase db reset --linked`, `DROP DATABASE`                                                                |

---

## 4. Security Hygiene Rules

- Never commit `.env`, PATs, or OAuth tokens into `.agents/mcp_config.json`.
- For production Supabase work, add `?project_ref=<your-ref>&read_only=true` to the `supabase` `serverUrl` during investigation sessions.
- Rotate `SUPABASE_ACCESS_TOKEN` and `GITHUB_MCP_PAT` immediately if exposed in logs or screenshots.
- Re-run `/mcp list` after upgrading any MCP package to verify new upstream tools do not silently bypass `enabledTools` / `disabledTools`.
