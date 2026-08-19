# Assuvo — Architecture

AI Insurance Sales & Onboarding Platform.

## Stack

| Domain       | Technology                                                        |
| ------------ | ----------------------------------------------------------------- |
| Frontend     | Next.js, React, TypeScript, Tailwind, shadcn/ui, TanStack Query   |
| Backend      | NestJS, TypeScript, Prisma, PostgreSQL, Redis, BullMQ             |
| AI           | Vapi (voice), OpenAI / Groq (LLM), RAG (base de connaissance)     |
| Documents    | Cloudflare R2 (private storage) + OCR API                         |
| Payments     | Stripe (payment links + webhooks)                                 |
| Messaging    | Resend (email), Twilio (SMS)                                      |

## Monorepo layout (pnpm workspaces + Turborepo)

```
apps/
  web/       Next.js app: dashboard, client portal, documents, payment, auth
  api/       NestJS API organized by domain: auth, leads, customers, ...
packages/
  config/    Shared base tsconfig
  types/     Shared domain types & enums
  validation/  Shared zod schemas (forms, API inputs)
  ui/        Shared utilities (cn), future shared components
infrastructure/
  docker-compose.yml   dev Postgres + Redis
docs/
  architecture.md
  api.md
```

## System overview

```
Client (Next.js on Vercel)
        │ HTTPS (REST, Bearer JWT)
        ▼
API (NestJS on Railway)
   ├─ PostgreSQL (Prisma)
   ├─ Redis / BullMQ (queues & workers)
   └─ external services: Vapi, LLM, Stripe, OCR, Resend, Twilio
```

## Deployments

- **Web** → Vercel (`apps/web`)
- **API + Postgres + Redis** → Railway (`apps/api`, see `apps/api/Dockerfile`)

## Data model (Sprint 1)

- `Organization` 1‑n `User` (roles: SUPER_ADMIN, COURTIER) — one organization = one broker
- `User` has access tokens (JWT access + refresh, hash stored for rotation)
- `Lead` (status: NEW → CONTACTED → QUALIFIED / REJECTED / HUMAN_REVIEW), scoped to org
- `Customer` — linked to an optional `leadId`, scoped to org

Logical pipeline: `Lead → Customer → Application` (Application arrives in Sprint 3).

## Environment variables

See `apps/api/.env.example` and `apps/web/.env.example`. JWT secrets must be changed for
production (Railway / Vercel settings).

## Local development

```bash
pnpm install
docker compose -f infrastructure/docker-compose.yml up -d   # Postgres + Redis
pnpm --filter @assuvo/api db:migrate
pnpm --filter @assuvo/api db:seed
pnpm dev
```