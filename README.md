# Assuvo

> AI-powered insurance sales & onboarding platform — from lead to issued policy, automatically.

Assuvo is a multi-tenant SaaS platform that automates insurance application management using AI-powered voice qualification. Brokers (courtiers) manage clients and applications, while an AI assistant handles initial qualification calls, updates lead status, and collects documents in the CRM.

[![Stack](https://img.shields.io/badge/stack-NestJS%20%2B%20Next.js-blue)](https://github.com/sohaib-bkt/assuvo)
[![Monorepo](https://img.shields.io/badge/monorepo-pnpm%20%2B%20Turborepo-orange)](https://github.com/sohaib-bkt/assuvo)
[![License](https://img.shields.io/badge/license-MIT-green)](./LICENSE)

---

## ✨ Features

- **AI voice qualification** — Vapi-powered assistant makes initial qualification calls, updates lead status, and collects documents.
- **Lead → Customer → Application pipeline** — structured CRM flow scoped per organization.
- **Per-organization configuration** — each broker org brings its own Vapi, Twilio, Stripe, and Resend credentials (with platform fallbacks where applicable).
- **Document management** — upload, OCR, and requirement tracking via Cloudflare R2.
- **Payments** — Stripe payment links and webhook-driven status updates.
- **Messaging** — transactional email (Resend) and SMS (Twilio).
- **Multi-tenant & role-based** — `SUPER_ADMIN` and `COURTIER` roles with organization scoping.
- **Client portal** — token-based public link for clients to upload documents and pay.

---

## 🏗️ Architecture

```
Client (Next.js on Vercel)
        │ HTTPS (REST, Bearer JWT)
        ▼
API (NestJS on Railway)
   ├─ PostgreSQL (Prisma)
   ├─ Redis / BullMQ (queues & workers)
   └─ external services: Vapi, LLM (OpenAI/Groq), Stripe, OCR, Resend, Twilio
```

### Tech stack

| Domain       | Technology                                                        |
| ------------ | ----------------------------------------------------------------- |
| Frontend     | Next.js, React, TypeScript, Tailwind, shadcn/ui, TanStack Query   |
| Backend      | NestJS, TypeScript, Prisma, PostgreSQL, Redis, BullMQ             |
| AI           | Vapi (voice), OpenAI / Groq (LLM), RAG knowledge base            |
| Documents    | Cloudflare R2 (private storage) + OCR API                         |
| Payments     | Stripe (payment links + webhooks)                                 |
| Messaging    | Resend (email), Twilio (SMS)                                      |

---

## 📁 Monorepo layout

```
assuvo/
├── apps/
│   ├── web/        Next.js dashboard + client portal (port 3000)
│   ├── api/        NestJS API (port 3001)
│   └── worker/     Background jobs (queues)
├── packages/
│   ├── database/   Prisma schema & migrations
│   ├── types/      Shared TypeScript types & enums
│   ├── validation/ Shared Zod schemas
│   ├── ui/         Shared UI utilities
│   └── ai/         AI agent logic
├── infrastructure/ Docker Compose (Postgres + Redis)
├── docs/           Architecture, API, developer guide
└── turbo.json
```

---

## 🚀 Getting started

### Prerequisites

- Node.js >= 20
- pnpm >= 11
- Docker (for local Postgres + Redis)

### Install & run

```bash
# 1. Install dependencies
pnpm install

# 2. Start Postgres + Redis
docker compose -f infrastructure/docker-compose.yml up -d

# 3. Apply migrations & seed demo data
pnpm --filter @assuvo/api db:migrate
pnpm --filter @assuvo/api db:seed   # admin@assuvo.local / admin1234

# 4. Run everything in dev mode
pnpm dev
```

- API: http://localhost:3001/api — Swagger at http://localhost:3001/api/docs
- Web: http://localhost:3000

### Environment variables

Copy the example files and fill in your secrets:

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
```

Key variables (see `apps/api/.env.example` for the full list):

| Variable | Description |
| -------- | ----------- |
| `DATABASE_URL` | PostgreSQL connection string |
| `JWT_SECRET` / `JWT_EXPIRES_IN` | Auth secrets (change in production) |
| `VAPI_WEBHOOK_SECRET` | Vapi webhook verification |
| `TWILIO_*` | Twilio credentials + phone number |
| `RESEND_API_KEY` / `RESEND_FROM` | Email delivery |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | Payments |
| `API_BASE_URL` | Public API base URL |

Web (`apps/web/.env.local`):

| Variable | Description |
| -------- | ----------- |
| `NEXT_PUBLIC_API_URL` | API base URL (e.g. `http://localhost:3001/api`) |
| `NEXT_PUBLIC_WS_URL` | WebSocket URL |

> ⚠️ Change all `change_me` secrets before staging/production.

---

## 📜 Commands

```bash
pnpm build / dev / lint / typecheck / test   # via Turborepo across all packages
pnpm db:generate / db:migrate / db:push      # Prisma (apps/api)
```

Per-app:

```bash
# API
cd apps/api
pnpm exec nest build
pnpm exec prisma migrate deploy
pnpm exec prisma generate
pnpm exec prisma db seed

# Web
cd apps/web
pnpm exec next dev
pnpm exec tsc --noEmit
```

> ⚠️ After `nest build`, copy the generated Prisma client:
> `mkdir -p dist/generated && cp -r src/generated/prisma dist/generated/prisma`

---

## 🔐 Demo credentials (seeded)

| Role | Email | Password |
| ---- | ----- | -------- |
| Super Admin | super@assuvo.local | superadmin1234 |
| Broker | broker@assuvo.local | broker1234 |
| API User | user@assuvo.local | password123 |

---

## 🌐 Key API endpoints (base `/api`)

### Auth
- `POST /auth/login` → `{ user, tokens: { accessToken } }`
- `POST /auth/register` → `{ user, tokens }`
- `POST /auth/me` → current user (Bearer required)

### Platform (Super Admin only)
- `GET /platform/organizations` — list all (masked secrets)
- `POST /platform/organizations` — create (returns API key)
- `GET /platform/organizations/:id/config` — get per-org config
- `PATCH /platform/organizations/:id/config` — update config

### Applications
- `GET /applications` — list (filtered by role)
- `GET /applications/:id` — detail
- `POST /applications` — create
- `PATCH /applications/:id/status` — update status

### Leads
- `POST /leads/assign` — assign lead to agent
- `POST /leads/:id/start` — start qualification

### Webhooks
- `POST /webhooks/vapi` — Vapi call events
- `POST /webhooks/stripe` — Stripe payment events
- `POST /webhooks/twilio` — Twilio status callbacks

---

## 🖥️ Frontend routes

| Path | Description | Auth |
| ---- | ----------- | ---- |
| `/` | Landing page | No |
| `/login` | Login | No |
| `/register` | Register | No |
| `/dashboard` | Main dashboard | Yes |
| `/dashboard/admin/organizations/[id]` | Per-org config | SUPER_ADMIN |
| `/dashboard/applications/:id` | Application detail | Yes |
| `/client/:token` | Public client link | No (token-based) |

---

## 🚢 Deployment

- **Web** → Vercel (`apps/web`)
- **API + Postgres + Redis** → Railway (`apps/api`, see `apps/api/Dockerfile`)

---

## 📚 Documentation

- [`docs/architecture.md`](./docs/architecture.md) — system overview & data model
- [`docs/api.md`](./docs/api.md) — API reference
- [`docs/developer-guide.md`](./docs/developer-guide.md) — development guide
- [`handoff.md`](./handoff.md) — project handoff & troubleshooting

---

## 🤝 Contributing

1. Fork the repo and create a feature branch.
2. Make changes following the conventions in [`AGENTS.md`](./AGENTS.md).
3. Run `pnpm typecheck && pnpm lint` before submitting.
4. Open a pull request.

---

## 📄 License

This project is licensed under the MIT License — see [LICENSE](./LICENSE) for details.
path: /home/sohaibbkt/dev/assuvo/README.md