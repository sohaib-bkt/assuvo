# AGENTS.md — Development Guide

## Project Structure
- **Monorepo:** Turborepo (apps/api, apps/web, apps/worker; packages/database, types, ai)
- **Framework:** NestJS (API) + Next.js (web) + Prisma (ORM)
- **Ports:** API :3001, Web :3000, Postgres :5432

---

## Essential Commands

### Build & Deploy
```bash
# API build + restart (required sequence)
pnpm exec nest build
mkdir -p dist/generated && cp -r src/generated/prisma dist/generated/prisma
kill $(lsof -t -i:3001 -sTCP:LISTEN) 2>/dev/null
nohup node --enable-source-maps dist/main.js > /tmp/opencode/api.log 2>&1 &

# Web type check
cd apps/web && pnpm exec tsc --noEmit

# Web build
pnpm exec next build
```

### Database
```bash
# Create migration
pnpm exec prisma migrate dev --name <name>

# Apply migrations
pnpm exec prisma migrate deploy

# Regenerate client (after schema changes)
pnpm exec prisma generate

# Seed data
pnpm exec prisma db seed
```

### Verification (after changes)
```bash
# Lint
pnpm exec eslint src/path/to/changed

# Type check
pnpm exec tsc --noEmit

# Test (if tests exist)
pnpm exec jest
```

---

## File Organization
```
apps/api/src/
├── auth/               → JWT authentication
├── platform/           → Super admin endpoints
├── applications/       → Core business logic
├── organizations/      → Org management
├── notifications/      → Email/SMS services
├── leads/              → Lead management
├── followups/          → Follow-up reminders
├── webhooks/           → Stripe/Twilio/Vapi webhooks
└── main.ts             → Bootstrap

apps/web/src/
├── app/                → Next.js App Router
│   ├── (auth)/         → Login/register
│   ├── dashboard/      → Protected dashboard
│   │   └── admin/      → Super admin pages
│   └── client/         → Public client link
├── components/         → React components
├── lib/                → Utilities, api client, types
└── hooks/              → Custom hooks
```

---

## Code Conventions

### Backend (NestJS)
- **Modules:** One per feature (ApplicationsModule, NotificationsModule, etc.)
- **Guards:** `@Roles(UserRole.SUPER_ADMIN)` for admin-only endpoints
- **DTOs:** Class-validator decorators, exported from `dto/` folders
- **Services:** Inject PrismaService for DB access
- **Error handling:** Use `NotFoundException`, `BadRequestException`, etc.

### Frontend (Next.js)
- **Components:** Functional components, hooks, shadcn/ui primitives
- **Data fetching:** Tanstack Query (`useQuery`, `useMutation`)
- **Auth:** `useAuth()` hook (AuthContext)
- **Forms:** React Hook Form + Zod validation
- **Styling:** Tailwind CSS + shadcn/ui (Radix primitives)

### Types (packages/types)
- **Shared interfaces:** Exported from `packages/types/src/index.ts`
- **Re-exported:** In `apps/web/src/lib/types.ts` (always import from there)

---

## Common Tasks

### Add a new API endpoint
1. Create DTO in `dto/` folder
2. Add service method (inject PrismaService)
3. Add controller method (with `@UseGuards`, `@Roles` if needed)
4. Export module if new
5. Test via curl/tsc

### Add a new frontend page
1. Create `apps/web/src/app/<path>/page.tsx`
2. Add to sidebar in `dashboard/layout.tsx` (if needed)
3. Use `useAuth()` for role-based rendering
4. Use `useQuery` for data fetching
5. Type check: `pnpm exec tsc --noEmit`

### Add a new database field
1. Update `packages/database/prisma/schema.prisma`
2. Create migration: `pnpm exec prisma migrate dev --name <name>`
3. Update types in `packages/types/src/index.ts`
4. Update services/controllers if needed

---

## Testing Approach
- **Unit tests:** Run `pnpm exec jest` in `apps/api` or `apps/web`
- **Integration tests:** Use `pnpm exec supertest` (NestJS)
- **E2E:** Manual via curl/tsc (browser automation blocked)
- **Verification:** Always run lint + type check after changes

---

## Gotchas to Avoid
1. **Prisma copy step:** After `nest build`, always run `mkdir -p dist/generated && cp -r src/generated/prisma dist/generated/prisma`
2. **JWT expiry:** Tokens expire in 15 minutes; use refresh or re-login
3. **No route middleware:** Role gating is client-side + API guards only
4. **PDF parsing:** Use `new PDFParse(new Uint8Array(buffer))` → `getText()` (Buffer not accepted)
5. **Twilio SMS:** Currently failing due to number mismatch; verify with curl, not SMS
6. **Browser automation:** Cannot install Chrome; verify UI via curl/tsc/eslint

---

## Troubleshooting

### API not responding
```bash
# Check logs
tail -f /tmp/opencode/api.log

# Health check
curl -s https://api.assuvo.online/api/health

# Restart
kill $(lsof -t -i:3001 -sTCP:LISTEN) 2>/dev/null
nohup node --enable-source-maps dist/main.js > /tmp/opencode/api.log 2>&1 &
```

### Web not compiling
```bash
# Check HMR logs
tail -f /tmp/opencode/web.log

# Type check
cd apps/web && pnpm exec tsc --noEmit

# Build
pnpm exec next build
```

### Database issues
```bash
# Check tables
docker exec -it assuvo-postgres psql -U assuvo -d assuvo -c "\dt"

# Reset migrations
pnpm exec prisma migrate reset --force
pnpm exec prisma db seed
```

### Type errors
```bash
# Check types
pnpm exec tsc --noEmit

# Check shared types
cat packages/types/src/index.ts
```

---

## Environment Setup

### Required
- Node.js 18+
- pnpm 8+
- Docker (for Postgres/Redis)

### Optional
- Stripe CLI (for webhooks)
- Twilio CLI (for testing)

### Verification
```bash
# Check Node version
node --version

# Check pnpm
pnpm --version

# Check Docker
docker ps
```

---

## Development Workflow
1. **Pull changes:** `git pull origin main`
2. **Install deps:** `pnpm install`
3. **Start services:** API + Web + Postgres
4. **Make changes:** Edit files
5. **Verify:** `pnpm exec tsc --noEmit && pnpm exec eslint <changed>`
6. **Test:** Curl API endpoints
7. **Build:** If deploying, run build commands
8. **Commit:** `git add . && git commit -m "feat: ..."`
9. **Push:** `git push origin main`

---

## Key Files Reference
- **Prisma schema:** `packages/database/prisma/schema.prisma`
- **Shared types:** `packages/types/src/index.ts`
- **API entry:** `apps/api/src/main.ts`
- **Web entry:** `apps/web/src/app/page.tsx`
- **Auth context:** `apps/web/src/lib/auth-context.tsx`
- **API client:** `apps/web/src/lib/api.ts`
- **Turborepo config:** `turbo.json`
- **Docker:** `docker-compose.yml`

---

## Contact & Support
- **Repo:** github.com/your-org/assuvo
- **Issues:** Use GitHub Issues
- **Docs:** See `handoff.md` for project details
