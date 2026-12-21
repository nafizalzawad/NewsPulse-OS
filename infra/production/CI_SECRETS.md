# GitHub Actions Repository Secrets (`ci-quality-gate.yml` & `cd-deploy.yml`)

Configure these under **GitHub Repository → Settings → Secrets and variables → Actions** (and under the `production` Environment for extra approval protection).

> **Security Rule:** `ci-quality-gate.yml` requires **zero** production secrets — all 5 CI jobs run against ephemeral local runners and non-secret CI placeholders. Only `cd-deploy.yml` (manual `workflow_dispatch` or `v*.*.*` release tags) uses the secrets below.

| Secret Name             | Used By         | Purpose & Scope                                                                      | How to Generate / Locate                                           |
| ----------------------- | --------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `SUPABASE_ACCESS_TOKEN` | `cd-deploy.yml` | Supabase CLI token for `supabase link` and `supabase db push --dry-run`.             | Supabase Dashboard → Account → Access Tokens                       |
| `SUPABASE_PROJECT_REF`  | `cd-deploy.yml` | Target production project reference ID (e.g., `abcdefghijklmnop`).                   | Supabase Dashboard → Project Settings → General → Reference ID     |
| `SUPABASE_DB_PASSWORD`  | `cd-deploy.yml` | Postgres password for migration dry-run connection.                                  | Supabase Dashboard → Project Settings → Database                   |
| `VPS_HOST`              | `cd-deploy.yml` | Public IPv4/hostname of the Ubuntu 24.04 VPS.                                        | VPS provider dashboard                                             |
| `VPS_USER`              | `cd-deploy.yml` | SSH deploy user (e.g., `deploy` or `root` with key-only auth).                       | Created during VPS setup                                           |
| `VPS_SSH_PORT`          | `cd-deploy.yml` | Optional SSH port (defaults to `22` if unset).                                       | Matches UFW rule in `vps-bootstrap.sh`                             |
| `VPS_SSH_KEY`           | `cd-deploy.yml` | Ed25519 **private** SSH key authorized in `~/.ssh/authorized_keys` on the VPS.       | `ssh-keygen -t ed25519 -C "github-cd-newspulse" -f ./newspulse_cd` |
| `GHCR_READ_TOKEN`       | `cd-deploy.yml` | Classic or fine-grained PAT with `read:packages` only so the VPS can pull from GHCR. | GitHub → Settings → Developer settings → Tokens (`read:packages`)  |

## Recommended `production` Environment Guardrails

1. Enable **Required reviewers** (yourself) on the `production` Environment in GitHub Settings so tagged releases pause for a 1-click sign-off before SSH deployment.
2. Rotate `VPS_SSH_KEY`, `GHCR_READ_TOKEN`, and `SUPABASE_ACCESS_TOKEN` every 90 days.
3. Never store `TOKEN_ENCRYPTION_MASTER_KEY`, `META_APP_SECRET`, or `TELEGRAM_BOT_TOKEN` in GitHub Secrets — keep runtime secrets strictly in `/opt/newspulse/infra/production/.env` (`chmod 600`) and Vercel Production Environment Variables.
