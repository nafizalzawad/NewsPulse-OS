# =============================================================================
# NewsPulse OS v2.0 — @newspulse/render-service Dockerfile
# Multi-stage build based on Playwright Ubuntu Noble with HarfBuzz/Pango/fontconfig.
# Strictly offline local fonts and Playwright Chromium shaping only.
# =============================================================================

# ---- Stage 1: TypeScript builder ----
FROM node:22-bookworm-slim AS builder

ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
WORKDIR /build
RUN npm install -g pnpm@12.16.1

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared-contracts/package.json packages/shared-contracts/tsconfig.json ./packages/shared-contracts/
COPY packages/shared-contracts/src ./packages/shared-contracts/src
COPY packages/design-tokens/package.json packages/design-tokens/tsconfig.json ./packages/design-tokens/
COPY packages/design-tokens/src ./packages/design-tokens/src
COPY apps/render-service/package.json apps/render-service/tsconfig.json ./apps/render-service/
COPY apps/render-service/src ./apps/render-service/src

RUN pnpm install --filter @newspulse/render-service... --frozen-lockfile
RUN pnpm --filter @newspulse/shared-contracts build \
    && pnpm --filter @newspulse/design-tokens build \
    && pnpm --filter @newspulse/render-service build

# ---- Stage 2: Production Playwright Chromium + HarfBuzz/Pango runtime ----
FROM mcr.microsoft.com/playwright:v1.50.0-noble AS runtime

ENV NODE_ENV=production \
    PORT=4010 \
    HOST=0.0.0.0 \
    NEWSPULSE_FONTS_DIR=/usr/local/share/fonts/newspulse

# Explicitly install and verify complex-script shaping libraries & Bangla system fallbacks.
RUN apt-get update && apt-get install -y --no-install-recommends \
      libharfbuzz0b \
      libpango-1.0-0 \
      libpangocairo-1.0-0 \
      fontconfig \
      fonts-noto-core \
      fonts-lohit-beng-bengali \
      ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && dpkg -s libharfbuzz0b libpango-1.0-0 libpangocairo-1.0-0 fontconfig >/dev/null

# Install locally bundled TTF fonts into system fontconfig registry (ZERO CDN fetches).
COPY apps/render-service/fonts /usr/local/share/fonts/newspulse
RUN fc-cache -f -v \
    && fc-list :lang=bn | grep -qi "Hind Siliguri" \
    && fc-list :lang=bn | grep -qi "Noto Sans Bengali" \
    && fc-list :lang=bn | grep -qi "Anek Bangla"

# Preserve monorepo relative layout so pnpm workspace symlinks resolve cleanly.
WORKDIR /app
RUN mkdir -p /app/apps/render-service /app/packages/shared-contracts /app/packages/design-tokens /tmp/newspulse-renders \
    && chown -R pwuser:pwuser /app /tmp/newspulse-renders

COPY --from=builder --chown=pwuser:pwuser /build/node_modules ./node_modules
COPY --from=builder --chown=pwuser:pwuser /build/packages/shared-contracts/package.json ./packages/shared-contracts/package.json
COPY --from=builder --chown=pwuser:pwuser /build/packages/shared-contracts/dist ./packages/shared-contracts/dist
COPY --from=builder --chown=pwuser:pwuser /build/packages/shared-contracts/node_modules ./packages/shared-contracts/node_modules
COPY --from=builder --chown=pwuser:pwuser /build/packages/design-tokens/package.json ./packages/design-tokens/package.json
COPY --from=builder --chown=pwuser:pwuser /build/packages/design-tokens/dist ./packages/design-tokens/dist
COPY --from=builder --chown=pwuser:pwuser /build/packages/design-tokens/node_modules ./packages/design-tokens/node_modules
COPY --from=builder --chown=pwuser:pwuser /build/apps/render-service/package.json ./apps/render-service/package.json
COPY --from=builder --chown=pwuser:pwuser /build/apps/render-service/dist ./apps/render-service/dist
COPY --from=builder --chown=pwuser:pwuser /build/apps/render-service/node_modules ./apps/render-service/node_modules

WORKDIR /app/apps/render-service
USER pwuser

EXPOSE 4010

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || '4010') + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/server.js"]
