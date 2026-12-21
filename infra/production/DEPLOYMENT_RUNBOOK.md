# NewsPulse OS v2.0 — Solo Founder Production Deployment Runbook

Target architecture:

- **Control Plane:** Vercel (`apps/web-dashboard`, Next.js 15 App Router)
- **Database & Auth:** Managed Supabase Cloud (PostgreSQL 17 + `pgvector` + `pg_cron`)
- **Asset CDN:** Cloudflare R2 (`assets.yourdomain.com`, plus private backup bucket)
- **Compute Node:** 1 × Ubuntu 24.04 VPS (4–8 GB RAM, \$10–\$20/mo) running Caddy 2 + Redis 7 + HarfBuzz `render-service` + `pipeline-workers` (Telegram Bot included)

---

## 1. Supabase Cloud Setup & Migrations

1. Create a Supabase Cloud project (Singapore `ap-southeast-1` recommended for low Dhaka latency).
2. Confirm extensions `pgcrypto`, `uuid-ossp`, `vector`, and `pg_trgm` are available (`pg_cron` optional).
3. Link and push migrations from your local machine (NEVER run `supabase db reset --linked`!):
   ```bash
   npx supabase link --project-ref <YOUR_PROJECT_REF>
   npx supabase db push
   ```
4. Verify in SQL Editor:
   - Migrations `0001` through `0007` applied cleanly.
   - All 18 tenant tables have `relrowsecurity = true` and `relforcerowsecurity = true`.
   - `social_accounts_status_check` allows `'NEEDS_REAUTH'`.
   - `post_analytics` includes `snapshot_status`.
5. Configure Auth redirect URLs:
   - `https://studio.yourdomain.com/auth/callback`
   - Disable public self-signup once your solo founder account is created.

---

## 2. Cloudflare R2 Buckets & Locked CORS

1. Create **two** buckets:
   - `newspulse-assets-prod` (public custom domain `assets.yourdomain.com` for rendered cards & Meta Graph URLs)
   - `newspulse-backups-prod` (strictly **private**, NO public domain — nightly encrypted Redis RDB backups)
2. Create an R2 API Token scoped strictly to Object Read & Write on those two buckets.
3. Attach CORS policy on `newspulse-assets-prod` (replace domain):
   ```json
   [
     {
       "AllowedOrigins": ["https://studio.yourdomain.com"],
       "AllowedMethods": ["GET", "HEAD"],
       "AllowedHeaders": ["*"],
       "MaxAgeSeconds": 86400
     }
   ]
   ```

---

## 3. VPS Bootstrap & Hardening (Ubuntu 24.04)

1. Provision a 4–8 GB RAM Ubuntu 24.04 VPS with your **SSH public key** attached.
2. Copy `infra/production/vps-bootstrap.sh` to the server and run once:
   ```bash
   sudo bash vps-bootstrap.sh
   ```
3. Verify hardening before closing your SSH session:
   ```bash
   sudo ufw status verbose      # Only 22/tcp, 80/tcp, 443/tcp, 443/udp allowed
   free -h                      # 4 GB swap active
   sysctl vm.swappiness         # vm.swappiness = 10
   sudo fail2ban-client status sshd
   ```
4. Point DNS `A` records to the VPS public IP:
   - `render-internal.yourdomain.com` → `<VPS_IP>` (optionally behind Cloudflare Zero Trust)
   - `webhook.yourdomain.com` → `<VPS_IP>`

---

## 4. VPS Environment & Stack Bring-Up

1. Clone repo into `/opt/newspulse` and create `/opt/newspulse/infra/production/.env` (`chmod 600 .env`):
   ```bash
   NEWSPULSE_DOMAIN=yourdomain.com
   ACME_EMAIL=ops@yourdomain.com
   NEXT_PUBLIC_APP_URL=https://studio.yourdomain.com
   REDIS_PASSWORD=<generate-32-byte-random>
   RENDER_INTERNAL_SERVICE_KEY=<generate-32-byte-random>
   TOKEN_ENCRYPTION_MASTER_KEY=<openssl rand -base64 32>
   TOKEN_ENCRYPTION_MASTER_KEY_PREV=
   BACKUP_ENCRYPTION_PASSPHRASE=<generate-32-byte-random>
   SUPABASE_URL=https://<project-ref>.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
   R2_ACCOUNT_ID=<cf-account-id>
   R2_ACCESS_KEY_ID=<r2-key>
   R2_SECRET_ACCESS_KEY=<r2-secret>
   R2_BUCKET_NAME=newspulse-assets-prod
   R2_BACKUP_BUCKET_NAME=newspulse-backups-prod
   R2_PUBLIC_BASE_URL=https://assets.yourdomain.com
   TELEGRAM_BOT_TOKEN=<botfather-token>
   TELEGRAM_WEBHOOK_SECRET=<generate-32-byte-random>
   ALLOWED_TELEGRAM_OPERATOR_IDS=<your-numeric-telegram-id>
   GEMINI_API_KEY=<key>
   ENABLE_MOTION_STUDIO=false
   ENABLE_X_PUBLISHER=false
   DAILY_CAP_LLM_USD=10.00
   DAILY_CAP_FIRECRAWL_CREDITS=500
   ```
2. Validate config & start:
   ```bash
   cd /opt/newspulse/infra/production
   docker compose -f docker-compose.prod.yml config -q
   docker compose -f docker-compose.prod.yml up -d --build
   docker compose -f docker-compose.prod.yml ps
   ```
3. Confirm Redis has **zero** public bindings:
   ```bash
   ss -tulpn | grep 6379   # MUST return empty output
   ```

---

## 5. Vercel Deployment (`apps/web-dashboard`)

1. Import the GitHub repository into Vercel:
   - **Root Directory:** `apps/web-dashboard`
   - **Framework Preset:** Next.js
   - **Install Command:** `pnpm install --frozen-lockfile`
   - **Build Command:** `pnpm turbo build --filter=@newspulse/web-dashboard...`
2. Set Environment Variables (Production):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (Server-only — NEVER prefix with `NEXT_PUBLIC_`)
   - `RENDER_SERVICE_URL=https://render-internal.yourdomain.com`
   - `RENDER_INTERNAL_SERVICE_KEY=<matching VPS key>`
   - `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_BASE_URL`
   - `NEXT_PUBLIC_APP_URL=https://studio.yourdomain.com`
3. Deploy and attach custom domain `studio.yourdomain.com`.

---

## 6. Post-Deploy Smoke Verification Checklist

- [ ] `curl -sS https://render-internal.yourdomain.com/health` returns `403 Forbidden` (missing key rejected).
- [ ] `curl -sS -H "X-Internal-Service-Key: $RENDER_INTERNAL_SERVICE_KEY" https://render-internal.yourdomain.com/health` returns `200 OK` with bundled Bangla fonts loaded.
- [ ] `curl -sS https://webhook.yourdomain.com/health` returns `404 Not Found` (only `/telegram/webhook` allowed).
- [ ] Sending `/status` from your authorized Telegram account replies with live queue depth, RAM, and daily spend caps.
- [ ] Logging into `https://studio.yourdomain.com/app/newsroom` loads Org A posts cleanly with zero hydration warnings.
- [ ] Trigger `/usr/local/bin/newspulse-redis-backup.sh` once and confirm an encrypted `.rdb.enc` object appears in `newspulse-backups-prod`.
- [ ] Keep `brand.auto_publish_tier1_enabled = false`, `ENABLE_MOTION_STUDIO = false`, and `ENABLE_X_PUBLISHER = false` during Week 1–2 Solo Beta.
