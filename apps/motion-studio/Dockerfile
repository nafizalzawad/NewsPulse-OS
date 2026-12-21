# =============================================================================
# NewsPulse OS v2.0 — @newspulse/motion-studio Dockerfile (Phase 2 Remotion)
# Ubuntu Noble + HarfBuzz/Pango/fontconfig + ffmpeg + offline Bangla TTF fonts.
# Feature-flagged off by default (ENABLE_MOTION_STUDIO=false) during Solo Beta.
# =============================================================================

FROM node:22-bookworm-slim AS base

ENV NODE_ENV=production \
    ENABLE_MOTION_STUDIO=false \
    REMOTION_CHROME_HEADLESS=1

# Install Linux complex-script shaping libs, ffmpeg, Chromium deps & Bangla fallbacks
RUN apt-get update && apt-get install -y --no-install-recommends \
      libharfbuzz0b \
      libpango-1.0-0 \
      libpangocairo-1.0-0 \
      fontconfig \
      fonts-noto-core \
      fonts-lohit-beng-bengali \
      ffmpeg \
      ca-certificates \
      libnss3 \
      libatk1.0-0 \
      libatk-bridge2.0-0 \
      libcups2 \
      libdrm2 \
      libxkbcommon0 \
      libxcomposite1 \
      libxdamage1 \
      libxfixes3 \
      libxrandr2 \
      libgbm1 \
      libasound2 \
    && rm -rf /var/lib/apt/lists/* \
    && dpkg -s libharfbuzz0b libpango-1.0-0 fontconfig ffmpeg >/dev/null

# Copy bundled local Bangla + Latin fonts into system fontconfig registry
COPY apps/render-service/fonts /usr/local/share/fonts/newspulse
RUN fc-cache -f -v \
    && fc-list :lang=bn | grep -qi "Hind Siliguri" \
    && fc-list :lang=bn | grep -qi "Noto Sans Bengali"

WORKDIR /app
RUN npm install -g pnpm@12.16.1

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared-contracts ./packages/shared-contracts
COPY packages/design-tokens ./packages/design-tokens
COPY apps/motion-studio ./apps/motion-studio

RUN pnpm install --filter @newspulse/motion-studio... --frozen-lockfile
RUN pnpm --filter @newspulse/shared-contracts build \
    && pnpm --filter @newspulse/design-tokens build \
    && pnpm --filter @newspulse/motion-studio build

WORKDIR /app/apps/motion-studio

CMD ["npx", "remotion", "render", "src/remotion-entry.ts", "NewsPulseBriefReel", "out/sample-reel.mp4", "--codec=h264", "--pixel-format=yuv420p", "--frames=0-299"]
