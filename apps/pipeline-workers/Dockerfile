# =============================================================================
# NewsPulse OS v2.0 — @newspulse/pipeline-workers Production Dockerfile
# Multi-stage Node.js 22 LTS slim image running as non-root `node` user.
# =============================================================================

# ---- Stage 1: TypeScript builder ----
FROM node:22-bookworm-slim AS builder

WORKDIR /build
RUN npm install -g pnpm@12.16.1

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared-contracts/package.json packages/shared-contracts/tsconfig.json ./packages/shared-contracts/
COPY packages/shared-contracts/src ./packages/shared-contracts/src
COPY packages/design-tokens/package.json packages/design-tokens/tsconfig.json ./packages/design-tokens/
COPY packages/design-tokens/src ./packages/design-tokens/src
COPY packages/ad-decision-engine/package.json packages/ad-decision-engine/tsconfig.json ./packages/ad-decision-engine/
COPY packages/ad-decision-engine/src ./packages/ad-decision-engine/src
COPY apps/pipeline-workers/package.json apps/pipeline-workers/tsconfig.json ./apps/pipeline-workers/
COPY apps/pipeline-workers/src ./apps/pipeline-workers/src

RUN pnpm install --filter @newspulse/pipeline-workers... --frozen-lockfile
RUN pnpm --filter @newspulse/shared-contracts build \
    && pnpm --filter @newspulse/design-tokens build \
    && pnpm --filter @newspulse/ad-decision-engine build \
    && pnpm --filter @newspulse/pipeline-workers build

# ---- Stage 2: Minimal Production Runtime ----
FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production \
    ENABLE_MOTION_STUDIO=false \
    ENABLE_X_PUBLISHER=false

WORKDIR /app
RUN mkdir -p /app/apps/pipeline-workers /app/packages/shared-contracts /app/packages/design-tokens /app/packages/ad-decision-engine \
    && chown -R node:node /app

COPY --from=builder --chown=node:node /build/node_modules ./node_modules
COPY --from=builder --chown=node:node /build/packages/shared-contracts/package.json ./packages/shared-contracts/package.json
COPY --from=builder --chown=node:node /build/packages/shared-contracts/dist ./packages/shared-contracts/dist
COPY --from=builder --chown=node:node /build/packages/shared-contracts/node_modules ./packages/shared-contracts/node_modules
COPY --from=builder --chown=node:node /build/packages/design-tokens/package.json ./packages/design-tokens/package.json
COPY --from=builder --chown=node:node /build/packages/design-tokens/dist ./packages/design-tokens/dist
COPY --from=builder --chown=node:node /build/packages/design-tokens/node_modules ./packages/design-tokens/node_modules
COPY --from=builder --chown=node:node /build/packages/ad-decision-engine/package.json ./packages/ad-decision-engine/package.json
COPY --from=builder --chown=node:node /build/packages/ad-decision-engine/dist ./packages/ad-decision-engine/dist
COPY --from=builder --chown=node:node /build/packages/ad-decision-engine/node_modules ./packages/ad-decision-engine/node_modules
COPY --from=builder --chown=node:node /build/apps/pipeline-workers/package.json ./apps/pipeline-workers/package.json
COPY --from=builder --chown=node:node /build/apps/pipeline-workers/dist ./apps/pipeline-workers/dist
COPY --from=builder --chown=node:node /build/apps/pipeline-workers/node_modules ./apps/pipeline-workers/node_modules

WORKDIR /app/apps/pipeline-workers
USER node

CMD ["node", "dist/index.js"]
