# Assuvo

AI Insurance Sales & Onboarding Platform — from lead to issued policy, automatically.

Monorepo using pnpm workspaces + Turborepo. See `docs/architecture.md` for the full picture.

## Apps

| Package         | Description                                            |
| --------------- | ------------------------------------------------------ |
| `apps/web`      | Next.js dashboard + client portal (Vercel)             |
| `apps/api`      | NestJS API (Railway)                                   |
| `packages/*`    | Shared config, types, validation, UI utilities         |

## Getting started

Requirements: Node.js >= 20, pnpm >= 11, Docker (for local Postgres/Redis).

```bash
pnpm install
docker compose -f infrastructure/docker-compose.yml up -d   # Postgres + Redis
pnpm --filter @assuvo/api db:migrate
pnpm --filter @assuvo/api db:seed        # admin@assuvo.local / admin1234
pnpm dev
```

- API: http://localhost:3001/api — Swagger at http://localhost:3001/api/docs
- Web: http://localhost:3000

## Commands

```bash
pnpm build / dev / lint / typecheck / test   # via Turborepo across all packages
pnpm db:generate / db:migrate / db:push      # Prisma (apps/api)
```

## Env

- `apps/api/.env.example` → `apps/api/.env`
- `apps/web/.env.example` → `apps/web/.env.local`

Change all `change_me` secrets for staging/production.