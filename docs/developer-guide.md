# Assuvo — Developer Guide From Zero

A complete beginner guide to the tools used in this project and how they fit together:
Next.js, NestJS, TypeScript, Prisma, PostgreSQL, Redis, BullMQ, pnpm, Turborepo, Docker,
JWT auth, shadcn/ui, TanStack Query, and the Vercel + Railway deployment.

---

## 1. The Big Picture

Assuvo is a **full-stack web application** split into two applications that talk to each other:

```
Your Browser
     │
     ▼
┌──────────────────┐         ┌────────────────────────────┐
│   Frontend        │  HTTPS  │   Backend (API)            │
│   Next.js         │◄───────►│   NestJS                   │
│   "apps/web"      │  JSON   │   "apps/api"               │
└──────────────────┘         └──────────┬─────────────────┘
                                        │
                              ┌─────────┴──────────┐
                              ▼                    ▼
                      PostgreSQL (data)      Redis (fast cache + queues)
                      via Prisma              via BullMQ
```

- **Frontend** = what the user sees (login page, dashboard). Runs in the browser, served by Next.js.
- **Backend/API** = the logic and data (authenticate users, store leads). Runs on a server.
- **Database** = storage. PostgreSQL is the "source of truth".
- **Redis** = an in-memory data store used for fast operations and background queues.

When you log in on the frontend, the frontend sends an HTTP request to the backend, the backend
checks the password against PostgreSQL, issues a token, and the frontend stores that token to
prove you are logged in on future requests.

Two important ideas:

1. **Client / Server.** The browser (client) and the server are two different machines. They
   communicate through HTTP requests/JSON responses. The frontend never touches the database
   directly — it always asks the backend.
2. **Monorepo.** Both apps live in one folder (`apps/`), sharing code through `packages/`.
   pnpm + Turborepo manage this.

---

## 2. Technology Map (What Is What)

| Tool | Category | What it does here |
| ---- | -------- | ----------------- |
| **TypeScript** | Language | Type-checked JavaScript. Catches errors before runtime. |
| **Next.js** | Frontend framework | Builds the web app (React + routing + server rendering). |
| **React** | UI library | Lets you build the UI as components. Next.js is built on it. |
| **Tailwind CSS** | Styling | Utility classes for styling, no separate CSS files needed. |
| **shadcn/ui** | Component library | Ready-made components (buttons, cards, inputs) you copy into your code. |
| **TanStack Query** | Data fetching | Handles loading/caching of backend data in the frontend. |
| **NestJS** | Backend framework | Organizes the API with modules/controllers/services. |
| **Prisma** | ORM | Lets you work with the database using TypeScript instead of raw SQL. |
| **PostgreSQL** | Database | Relational SQL database — stores users, leads, etc. |
| **Redis** | In-memory DB / queue | Fast cache + job queue. |
| **BullMQ** | Job queue | Runs background jobs (SMS, calls) using Redis. |
| **JWT** | Auth tokens | Tokens that prove a user is logged in. |
| **bcryptjs** | Password hashing | Securely stores passwords (never store raw passwords). |
| **pnpm** | Package manager | Installs and manages dependencies across the monorepo. |
| **Turborepo** | Build orchestrator | Runs build/lint/test for all apps in parallel with caching. |
| **Docker** | Containerization | Gives you PostgreSQL/Redis in an isolated container. |
| **Vercel** | Hosting | Deploys the frontend. |
| **Railway** | Hosting | Deploys the backend + database + Redis. |
| **GitHub Actions** | CI/CD | Automatically runs checks and deploys when you push. |

--- 

## 3. Basics You Need First

### 3.1 What is a web server?

A web server is a program waiting for HTTP requests. A request is like a letter. It has:

- a **method**: `GET` (read), `POST` (create), `PATCH` (update), `DELETE` (remove)
- a **path** (`/auth/login`)
- a **body** (JSON data, for POST/PATCH)
- **headers** (extra metadata, e.g. an auth token)

The server reads the request and returns a **response**: a status code (`200` ok, `401`
unauthorized, `400` bad input…) and usually a JSON body.

### 3.2 What is an API?

An API is the public entry point of the backend. Each URL is an "endpoint". Example:
`POST http://localhost:3001/api/auth/login` takes `{ email, password }` and returns
`{ user, tokens }`.

### 3.3 What is an ORM?

An ORM (Object-Relational Mapper) translates between your database tables and TypeScript
objects. Instead of writing SQL like `SELECT * FROM users WHERE email = ...`, you write:

```ts
await prisma.user.findUnique({ where: { email: 'a@b.io' } });
```

Prisma is the ORM used here.

---

## 4. Frontend: Next.js

### 4.1 What Next.js does

Next.js is a React framework that adds:

- **File-based routing** — files in `src/app/` become URLs automatically.
- **Server Components** — React components that run on the server and send HTML to the browser
  (faster). Client Components run in the browser for interactivity.
- **Build + deployment** — `next build` produces an optimized production bundle.

### 4.2 App Router structure (`src/app/`)

Each folder with a `page.tsx` becomes a route:

```
src/app/
  layout.tsx              → wraps every page (fonts, providers)
  page.tsx                → the route "/" (redirects to /dashboard)
  (auth)/login/page.tsx   → the route /login
  (auth)/register/page.tsx→ the route /register
  dashboard/page.tsx      → the route /dashboard
  dashboard/layout.tsx    → a layout for everything under /dashboard
```

- **Layouts** wrap pages; they persist across navigation and can hold the sidebar/nav.
- **Route groups** — folders in parentheses `(auth)` group routes WITHOUT adding a URL
  segment (they share the root layout but get their own sub-layout). Folders like `dashboard`
  DO become a URL segment.
- **`"use client"`** at the top of a file marks a Client Component (needs browser interactivity,
  e.g. forms). Without it, the component runs on the server.

### 4.3 The important frontend files in this project

| File | Purpose |
| ---- | ------- |
| `src/components/providers.tsx` | Wraps the app with TanStack Query + Auth provider + Toaster. |
| `src/lib/api.ts` | A small HTTP client: reads the stored token, calls the API, parses errors. |
| `src/lib/auth-context.tsx` | "Auth state" for the whole app: current user, login/logout, loads user on startup. |
| `src/lib/types.ts` | TypeScript types shared with the frontend (re-exported from `@assuvo/types`). |
| `src/app/(auth)/login/page.tsx` | The login form. |
| `src/app/dashboard/layout.tsx` | Protected layout: if not logged in, redirect to /login. |
| `src/components/ui/*` | shadcn/ui components (Button, Input, Card, Badge…). |

### 4.4 How the login flow works

1. `login/page.tsx` (Client Component) collects `email` + `password`.
2. It calls `useAuth().login(...)` from `auth-context.tsx`.
3. `auth-context` calls `api.post('/auth/login', ...)` → `apps/api` validates credentials.
4. On success the backend returns `{ user, tokens }`; the context stores the tokens in
   `localStorage` and sets `user` in memory.
5. The page calls `router.push('/dashboard')`. The dashboard layout checks `useAuth()`,
   sees a user, and renders the dashboard.

### 4.5 React essentials

- **Component** = a function that returns JSX (UI). `<Button />`.
- **State** = data a component remembers: `const [email, setEmail] = useState("")`.
- **Props** = inputs passed to a component: `<Card title="Hello">`.
- **Effect** = code that runs after render: `useEffect(() => { ... }, [deps])`.
- **Context** = shared state for many components (auth) without passing props everywhere.
- **Hook** = functions like `useState` that let components use React features.

---

## 5. Backend: NestJS

### 5.1 What NestJS does

NestJS is a structured backend framework. It forces your code into a clean pattern, making it
easy to scale. Core pieces:

- **Module** — a box that groups related code (e.g. `AuthModule` groups auth stuff).
- **Controller** — receives HTTP requests and routes them. Has the route decorators.
- **Service** — contains the business logic (called by the controller).
- **Provider** — anything injectable (services, etc.). **Dependency injection (DI)** passes
  providers into each other automatically via the constructor.
- **DTO** (Data Transfer Object) — a class describing what a request body should look like;
  NestJS validates it automatically.
- **Guard** — a check that runs before the controller (e.g. "is this user authenticated?").

### 5.2 The API folders AND their roles

```
src/
  main.ts            → bootstrap: creates the server, enables CORS, validation, Swagger
  app.module.ts      → root module that imports all other modules
  config/env.ts      → validates environment variables (secrets) on startup
  prisma/            → PrismaService (database connection)
  auth/              → register, login, refresh, logout + JWT strategy
  users/             → GET /users/me (current user)
  leads/             → CRUD for leads, scoped to your organization
  health/            → GET /health (liveness check)
  platform/          → Admin SaaS: list/create/suspend broker organizations (SUPER_ADMIN)
  webhooks/          → public lead intake + Vapi call callbacks + agent quote tool
  voice/             → outbound call orchestration and call/transcript storage
  pricing/           → broker pricing grid served to the agent during calls
  common/            → shared decorators & guards (CurrentUser, JwtAuthGuard, RolesGuard)
```

### 5.3 How a request travels through NestJS

```
Request → [Guard] → [Controller] → [Service] → [Prisma] → PostgreSQL
  POST /auth/login    "is auth     validate    checks        verify
                      needed?"     the body    the password  the user exists
```

For example, `leads.controller.ts`:

```ts
@Post()                                          // POST /api/leads
create(@CurrentUser() user, @Body() dto: CreateLeadDto) {
  return this.leadsService.create(user.organizationId, dto);
}
```

- `@Post()` = respond to POST requests.
- `@CurrentUser()` = our custom decorator that pulls the authenticated user from the token.
- `@Body()` = the cleaned & validated request body (a DTO).
- `LeadsService` does the actual database work and is injected via the constructor
  (dependency injection).

### 5.4 DTOs and validation

`CreateLeadDto` is a plain class with decorators:

```ts
export class CreateLeadDto {
  @IsEmail()
  @IsOptional()
  email?: string;

  @IsEnum(LeadSource)
  @IsOptional()
  source?: LeadSource;
}
```

Because `main.ts` installs a global `ValidationPipe` with `whitelist: true`, NestJS validates
every request body against these rules and rejects bad input with a `400` automatically.

---

## 6. Database: PostgreSQL + Prisma

### 6.1 PostgreSQL

PostgreSQL is a **relational database**: data lives in tables connected by relationships.

- A table has rows (records) and columns (fields).
- `organization` table holds organizations; `user` table holds users; a `user` row has an
  `organizationId` column pointing at its organization (a foreign key).
- Relationships: `Organization 1 --- n User` (one org, many users).

### 6.2 Prisma — the ORM

Prisma reads a schema file and generates a typed client.

**`apps/api/prisma/schema.prisma`** defines the data model. Example from this project:

```prisma
model Organization {
  id   String @id @default(cuid())
  name String
  users User[]
}

model User {
  id             String  @id @default(cuid())
  email          String  @unique
  passwordHash   String
  role           UserRole
  organizationId String
  organization   Organization @relation(fields: [organizationId], references: [id])
}
```

Key points:

- The models are plain; Prisma creates matching PostgreSQL tables from them.
- **Migrations** (`prisma migrate dev`) generate the SQL to create/change tables and keep them
  in sync with the schema.
- **Generate** (`prisma generate`) creates the TypeScript client in `src/generated/prisma`.
- The generated client gives you `prisma.user.findUnique(...)`, `prisma.lead.create(...)`, etc.,
  all type-safe.

**Prisma v7 note:** Prisma 7 uses a driver adapter. In `prisma.service.ts`:

```ts
const adapter = new PrismaPg({ connectionString: config.get('DATABASE_URL') });
super({ adapter });
```

`apps/api/prisma.config.ts` provides the connection URL for the CLI (migrations).

### 6.3 The current data model

```
Organization 1 ─── n User        (roles: SUPER_ADMIN, COURTIER) — one org = one broker
Organization 1 ─── n Lead        (status: NEW → CONTACTED → QUALIFIED/REJECTED/HUMAN_REVIEW)
Organization 1 ─── n Customer    (Customer may link to one Lead)
```

`Application` (the core dossier) links each lead to its calls, documents, secure link and payment. Added in Sprint 1.

### 6.4 Seed

`apps/api/prisma/seed.ts` creates a demo organization + `admin@assuvo.local` / `admin1234`
so you can log in immediately after migrating.

---

## 7. Redis + BullMQ (queues)

### 7.1 Redis

Redis is an **in-memory data store** (fast, but data can be lost if you don't persist it). It's
used for:

- caching
- job queues (via BullMQ)
- temporary data (rate limits, sessions)

In this project, `BullModule.forRoot(...)` in `app.module.ts` connects to Redis
(`REDIS_URL=redis://localhost:6379`).

### 7.2 BullMQ

BullMQ is a **job queue** built on Redis. It lets you run work in the background instead of
blocking an HTTP request.

- **Producer** adds a job (e.g. "send SMS to lead 42").
- **Worker** picks it up and processes it later.

The roadmap uses it later for: document OCR, reminder sequences (SMS at J0, call at J1…). For
Sprint 1 we only configured the infrastructure (Redis connection ready).

```ts
// Later (Sprint 4+), roughly:
await queue.add('send-sms', { leadId: '42' });
// a worker services it: await worker.process(async (job) => { ... });
```

---

## 8. Authentication (JWT + bcrypt)

### 8.1 Concepts

- **bcrypt** — hashes passwords. You only ever store the hash; you compare on login.
- **JWT (JSON Web Token)** — a signed token proving "this request is from user X".
  Format: `header.payload.signature`. Anyone with the secret can read it. Contains `sub` (user
  id), `role`, `organizationId`, an expiry.
- **Access token** — short-lived (15 min), sent on every request.
- **Refresh token** — long-lived (7 days), used only to get a new access token. We store a
  **hash** of it so a stolen DB doesn't leak usable tokens.

### 8.2 Flow in this project

1. `POST /auth/register` → creates organization + user, returns `{ user, tokens }`.
2. `POST /auth/login` → checks bcrypt hash, returns `{ user, tokens }`.
3. Frontend stores tokens and sends `Authorization: Bearer <accessToken>` on each call.
4. `JwtAuthGuard` runs `JwtStrategy.validate(payload)` to turn the token into `{ id, email,
   role, organizationId }` and attaches it to the request.
5. `RolesGuard` (in `common/`) can require specific roles using the `@Roles(...)` decorator.

---

## 9. Styling: Tailwind CSS + shadcn/ui

- **Tailwind** = utility classes directly in JSX: `className="text-sm text-muted-foreground"`.
  No separate stylesheet per component. Configured in `globals.css` (CSS variables).
- **shadcn/ui** = copy-paste components built on Tailwind + Radix. Not a package you "install";
  files live in `src/components/ui/`. You add more with:
  ```bash
  pnpm --filter @assuvo/web dlx shadcn@latest add button
  ```
- The `cn()` utility (in `packages/ui`) merges class names.

---

## 10. Data Fetching: TanStack Query

TanStack Query manages server data state in the frontend: loading/error/caching/refetching.

```ts
const { data, isLoading } = useQuery({
  queryKey: ['me'],
  queryFn: () => api.get('/users/me'),
});
```

Why it matters: without it you'd write lots of `useEffect` + `fetch` + loading flags by hand.
The `QueryClientProvider` in `providers.tsx` makes hooks available app-wide.

---

## 11. The Monorepo: pnpm workspaces + Turborepo

### 11.1 pnpm workspaces

A monorepo holds multiple packages in one git repo. `pnpm-workspace.yaml` declares which
folders are packages:

```yaml
packages:
  - "apps/*"      # apps/web, apps/api
  - "packages/*"  # config, types, validation, ui
```

pnpm creates a single shared dependency store, so installs are fast and disk is saved.

### 11.2 The shared packages

| Package | What it holds |
| ------- | ------------- |
| `@assuvo/config` | Shared `tsconfig.base.json` that others extend. |
| `@assuvo/types` | Shared TypeScript types/enums (used by the frontend). |
| `@assuvo/validation` | Shared zod schemas for login/register forms. |
| `@assuvo/ui` | Utilities like `cn()`; future home of shared UI components. |

The web app imports these directly (source, not built files) via `transpilePackages` in
`next.config.ts`.

### 11.3 Turborepo

Turborepo (`turbo.json`) runs the same script across every package in parallel with caching:

```json
"scripts": {
  "build": "turbo run build",
  "dev": "turbo run dev",
  "lint": "turbo run lint",
  "test": "turbo run test"
}
```

- `pnpm build` → runs `build` in each app/package, skipping ones with no such script.
- **Caching**: if nothing changed, Turbo replays the previous result — very fast.
- `dependsOn: ["^build"]` — builds dependencies before their dependents.

The `pnpm.onlyBuiltDependencies` → `allowBuilds` entry in `pnpm-workspace.yaml` tells pnpm it
is OK for packages like `prisma` to run their install scripts (supply-chain protection).

---

## 12. Environment Variables

Secrets/config live in `.env` files, NOT in code:

- `apps/api/.env` (from `.env.example`) — `DATABASE_URL`, `JWT_*_SECRET`, `REDIS_URL`, `PORT`.
- `apps/web/.env.local` (from `.env.example`) — `NEXT_PUBLIC_API_URL`.

- `apps/api/src/config/env.ts` validates these with class-validator when the server starts and
  fails fast if required ones are missing.
- Next.js exposes vars prefixed `NEXT_PUBLIC_` to the browser.

⚠️ `.env` files are git-ignored. Production secrets go in Vercel / Railway settings.

---

## 13. Docker

### 13.1 What Docker is

Docker packages software into **containers** — lightweight, isolated environments containing
an app and everything it needs. Images (a recipe) → Containers (a running instance).

For you, Docker's simplest use: **running PostgreSQL and Redis without installing them**.

### 13.2 docker-compose

`docker-compose.yml` describes multiple containers to run together:

```yaml
services:
  postgres:
    image: postgres:17-alpine
    environment:
      POSTGRES_USER: assuvo
      POSTGRES_PASSWORD: assuvo
      POSTGRES_DB: assuvo
    ports:
      - "5432:5432"        # host : container
```

```bash
docker compose -f infrastructure/docker-compose.yml up -d
```

This starts Postgres on `localhost:5432` and Redis on `localhost:6379` — exactly what
`apps/api/.env` points at. `docker-compose` also sets healthchecks, so your API can wait for the
database to be ready.

### 13.3 Dockerfiles for deployment

`apps/api/Dockerfile` describes how to container-build the backend:

```dockerfile
# 1. Build stage: install deps + compile NestJS to dist/
FROM node:24-alpine AS builder ...
# 2. Runtime stage: slim image with just what's needed
FROM node:24-alpine ...
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && node dist/main.js"]
```

On boot it runs migrations, then starts the server. This is what **Railway** builds.

---

## 14. Deployment: Vercel + Railway + GitHub Actions

### 14.1 The split

| Piece | Where it runs |
| ----- | ------------- |
| `apps/web` (Next.js) | **Vercel** — served at the edge, fast globally. |
| `apps/api` (NestJS) | **Railway** — long-running server, always up. |
| PostgreSQL + Redis | **Railway** (managed instances) or your server. |

Why two platforms? Vercel is great at static/edge frontends but less suitable for long-running
API servers + queues. Railway runs the API and infrastructure reliably. They talk over HTTPS —
the browser talks to Vercel, the frontend then calls the Railway API URL (set as
`NEXT_PUBLIC_API_URL`).

### 14.2 GitHub Actions (CI/CD)

`.github/workflows/ci.yml` runs automatically on every push/PR:

1. **ci** job: install → build → typecheck → lint → test (all packages).
2. **deploy-web**: if on `main` and Vercel secrets are set → deploy frontend.
3. **deploy-api**: if on `main` and Railway secret set → deploy backend.

Deploy jobs are gated behind secrets, so they quietly skip until you add:
`VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`, `RAILWAY_TOKEN`.

---

## 15. Walking Through a Real Request (end to end)

Let's trace "new user registers".

```
1. Browser        user fills form on /register
2. register/page  zod validates input (packages/validation)
3. auth-context   api.post('/auth/register', {...})
                  └ requests hits:
4. NestJS         JwtAuthGuard? (no, public)
5. AuthController @Post('register') → AuthService.register(dto)
6. AuthService    bcrypt.hash(password)
                  prisma.organization.create(...)
                  prisma.user.create(...)
                  issueTokens() → sign Async JWT access+refresh
                  store refresh token hash
                  → returns { user, tokens }
7. REST           response JSON over HTTP back to the browser
8. auth-context   storeTokens(localStorage), setUser(user)
9. router.push('/dashboard')
10. Dashboard     layout RequireAuth sees user → sidebar + page renders
```

Every future feature (lead, quote, payment…) follows this same shape: **Path → Guard →
Controller → Service → Prisma/Redis → external service**.

---

## 16. Common Commands (cheatsheet)

Run from the repo root:

| Command | What it does |
| ------- | ------------ |
| `pnpm install` | Install all dependencies for all packages. |
| `pnpm dev` | Run web + API in watch mode (Turborepo). |
| `pnpm build` | Build everything. |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | Quality gates. |
| `docker compose -f infrastructure/docker-compose.yml up -d` | Start Postgres + Redis. |
| `pnpm --filter @assuvo/api db:migrate` | Apply Prisma schema changes. |
| `pnpm --filter @assuvo/api db:seed` | Create demo org + admin user. |
| `curl http://localhost:3001/api/health` | Check the API is alive. |

URLs:
- Web dev server: http://localhost:3000
- API: http://localhost:3001/api
- API Swagger docs: http://localhost:3001/api/docs

---

## 17. Glossary (quick)

- **Component** — a reusable piece of UI.
- **Endpoint / Route** — one URL the server answers.
- **HTTP** — the protocol the frontend/backend use to talk.
- **JSON** — the text format used to send data.
- **ORM** — a layer that maps tables to code objects.
- **Migration** — a versioned change to the database schema.
- **JWT** — a signed login token.
- **Guard / Middleware** — code that runs before the handler.
- **DI (dependency injection)** — NestJS automatically provides services to each other.
- **CI/CD** — continuous integration/delivery: automation that checks and deploys code.
- **Container** — an isolated, portable runtime environment (Docker).