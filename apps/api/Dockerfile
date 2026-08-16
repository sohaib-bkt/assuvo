# Build from the repository root so workspace files are available:
#   docker build -f apps/api/Dockerfile .

# ---- Build stage ----
FROM node:24-alpine AS builder
RUN corepack enable
WORKDIR /app
RUN pnpm --version

COPY pnpm-workspace.yaml package.json turbo.json pnpm-lock.yaml ./
COPY apps/api/package.json ./apps/api/
COPY packages ./packages

RUN pnpm install --frozen-lockfile=false

COPY apps/api ./apps/api
RUN pnpm --filter @assuvo/api build

# ---- Runtime stage ----
FROM node:24-alpine
RUN corepack enable
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/api/package.json ./apps/api/package.json
COPY --from=builder /app/apps/api/dist ./apps/api/dist
COPY --from=builder /app/apps/api/prisma ./apps/api/prisma

WORKDIR /app/apps/api
EXPOSE 3001
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && node dist/main.js"]