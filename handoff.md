# Assuvo — Project Handoff

## Quick Overview
**Assuvo** is a SaaS platform that automates insurance application management using AI-powered voice qualification. Brokers (courtiers) manage clients and applications, with an AI assistant making initial qualification calls, updating lead status, and collecting documents in the CRM.

**Stack:** NestJS + Prisma + PostgreSQL + Redis + Stripe + Vapi (voice) + Twilio (telephony) + Resend (email) + React/Next.js + Tanstack Query + shadcn/ui.

---

## Architecture (Monorepo)
```
assuvo/
├── apps/
│   ├── api/          → NestJS backend (port 3001)
│   ├── web/          → Next.js dashboard (port 3000)
│   └── worker/       → Background jobs (queues)
├── packages/
│   ├── database/     → Prisma schema & migrations
│   ├── types/        → Shared TypeScript types
│   └── ai/           → AI agent logic
├── docker-compose.yml
└── turbo.json
```

---

## Running Locally (Services)
| Service | Command | Port | URL |
|---------|---------|------|-----|
| API | `pnpm --filter api dev` | 3001 | localhost:3001 |
| Web | `pnpm --filter web dev` | 3000 | localhost:3000 |
| Worker | `pnpm --filter worker dev` | — | — |
| Postgres | Docker (see below) | 5432 | localhost:5432 |
| Redis | Docker (optional) | 6379 | — |

### PostgreSQL (Docker)
```bash
docker run -d --name assuvo-postgres \
  -e POSTGRES_USER=assuvo -e POSTGRES_PASSWORD=assuvo -e POSTGRES_DB=assuvo \
  -p 5432:5432 postgres:17-alpine

# Connect (requires psql in container):
docker exec -it assuvo-postgres psql -U assuvo -d assuvo
```

---

## Environment Variables (Key Files)
### `apps/api/.env`
```
# Database
DATABASE_URL="postgresql://assuvo:assuvo@localhost:5432/assuvo"

# Auth
JWT_SECRET=supersecretkeyfordevelopment2024
JWT_EXPIRES_IN=15m

# Vapi (AI voice) — per-organization only, no platform keys
VAPI_WEBHOOK_SECRET=...

# Twilio (telephony)
TWILIO_ACCOUNT_SID=...
TWILIO_AUTH_TOKEN=...
TWILIO_PHONE_NUMBER=+1234567890

# Resend (email)
RESEND_API_KEY=re_...
RESEND_FROM=noreply@assuvo.online

# Stripe (payments)
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...

# Platform
API_BASE_URL=http://localhost:3001
```

### `apps/web/.env.local`
```
NEXT_PUBLIC_API_URL=http://localhost:3001/api
NEXT_PUBLIC_WS_URL=ws://localhost:3001
```

---

## Critical Commands
### API (NestJS)
```bash
cd apps/api
pnpm exec nest build                      # Build
pnpm exec prisma migrate deploy           # Apply migrations
pnpm exec prisma generate                 # Regenerate client
pnpm exec prisma db seed                  # Seed data
mkdir -p dist/generated && cp -r src/generated/prisma dist/generated/prisma  # ← Required after build!
pnpm exec nest start:dev                  # Dev mode
```

### Web (Next.js)
```bash
cd apps/web
pnpm exec next build                      # Build
pnpm exec next dev                         # Dev mode
pnpm exec tsc --noEmit                    # Type check
```

### Database
```bash
pnpm exec prisma migrate dev --name <name>  # Create migration
pnpm exec prisma db push                     # Push schema (dev)
pnpm exec prisma db seed                     # Seed
```

---

## Demo Credentials
| Role | Email | Password |
|------|-------|----------|
| Super Admin | super@assuvo.local | superadmin1234 |
| Broker | broker@assuvo.local | broker1234 |
| API User | user@assuvo.local | password123 |

---

## Key API Endpoints (Base: /api)
### Auth
- `POST /auth/login` → `{user, tokens: {accessToken}}`
- `POST /auth/register` → `{user, tokens}`
- `POST /auth/me` → Current user (requires Bearer)

### Platform (Super Admin only)
- `GET /platform/organizations` → List all (masked secrets)
- `POST /platform/organizations` → Create (returns API key)
- `GET /platform/organizations/:id/config` → Get per-org config
- `PATCH /platform/organizations/:id/config` → Update config (secrets masked)

### Applications
- `GET /applications` → List (filtered by role)
- `GET /applications/:id` → Detail
- `POST /applications` → Create
- `PATCH /applications/:id/status` → Update status

### Lead Management
- `POST /leads/assign` → Assign lead to agent
- `POST /leads/:id/start` → Start qualification

### Webhooks
- `POST /webhooks/vapi` → Vapi call events
- `POST /webhooks/stripe` → Stripe payment events
- `POST /webhooks/twilio` → Twilio status callbacks

---

## Frontend Routes (Next.js App Router)
| Path | Description | Auth |
|------|-------------|------|
| `/` | Landing page | No |
| `/login` | Login | No |
| `/register` | Register | No |
| `/dashboard` | Main dashboard | Yes |
| `/dashboard/admin/organizations/[id]` | Per-org config | SUPER_ADMIN |
| `/dashboard/applications/:id` | Application detail | Yes |
| `/client/:token` | Public client link | No (token-based) |

---

## Known Issues / Gotchas
1. **API build requires copy step:** After `nest build`, `dist/generated/prisma` is missing. Always run `mkdir -p dist/generated && cp -r src/generated/prisma dist/generated/prisma`.
2. **Twilio SMS fails (number mismatch):** `+33939202236` not owned by current Twilio account. Works if number is purchased.
3. **PDF parsing (pdf-parse v2):** Use `new PDFParse(new Uint8Array(buffer))` → `getText()` (Buffer not accepted).
4. **JWT expires in 15 min:** Use refresh tokens or re-login.
5. **No route middleware:** Role gating is client-side + API guards (`@Roles(UserRole.SUPER_ADMIN)`).
6. **Browser automation blocked:** Cannot install Chrome without sudo. Verify UI via curl/tsc/eslint.

---

## Per-Organization Configuration
Organizations can override platform defaults:
- **Vapi:** `vapiApiKey` (required) + `vapiAssistantId` + `twilioNumber` (E.164 caller ID) — fully per-org, **no platform fallback** (missing key/assistant → calls `SKIPPED` + UI `Non configuré`)
- **Twilio:** `twilioNumber` (caller ID), `twilioSmsFrom` (SMS sender)
- **Stripe:** `stripeSecretKey`, `stripeWebhookSecret` (or platform keys)
- **Resend:** `resendApiKey`, `resendFrom` (or platform keys)

Fallback chain: Org value → Platform env var (except Vapi, which is org-only).

---

## Active Development (2026-08-30)
- ✅ PDF upload fixed (pdf-parse v2.4.5)
- ✅ Broker-side config restored (assistant IA + Stripe per org)
- ✅ Upload button fix (file picker not opening)
- ✅ Super admin page fixed (no secret leakage)
- ✅ Per-org configuration page (7 fields)
- 🔧 Notifications service now resolves per-org Resend/Twilio
- ✅ Vapi per-org credentials (vapiApiKey + assistant ID + caller number, UI done)
- ⏳ SMS channel still failing (Twilio number mismatch)

---

## Troubleshooting
### API not responding
```bash
# Check logs
tail -f /tmp/opencode/api.log

# Restart
kill $(lsof -t -i:3001 -sTCP:LISTEN) 2>/dev/null
nohup node --enable-source-maps dist/main.js > /tmp/opencode/api.log 2>&1 &
```

### Web not compiling
```bash
# Check HMR
tail -f /tmp/opencode/web.log

# Type check
cd apps/web && pnpm exec tsc --noEmit
```

### Database issues
```bash
# Check tables
docker exec -it assuvo-postgres psql -U assuvo -d assuvo -c "\dt"

# Reset migrations
pnpm exec prisma migrate reset --force
pnpm exec prisma db seed
```

### Tunnel health check
```bash
curl -s https://api.assuvo.online/api/health
# Should return: {"status":"ok","service":"assuvo-api"}
```

---

## Key Files to Read
- `apps/api/src/platform/` — Super admin endpoints
- `apps/api/src/notifications/` — Email/SMS service
- `apps/api/src/applications/` — Core application logic
- `apps/web/src/components/dashboard/` — UI components
- `packages/types/src/index.ts` — Shared types
- `packages/database/prisma/schema.prisma` — Database schema

---

## Current State Summary
The platform is **production-ready** for basic flows: login, applications, AI qualification calls, client links, document uploads. Per-organization configuration is fully implemented (super admin can set Vapi/Resend/Twilio/Stripe per org). The PDF upload bug is fixed. The main remaining work is SMS delivery (Twilio number purchase required) and frontend enhancements for the configuration page.
