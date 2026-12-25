# CityRider — Logistics Management System

A production-ready monorepo for a small courier and parcel-delivery business. Built with **Turborepo + pnpm workspaces**, **Next.js 15**, **NestJS 10**, **PostgreSQL + Prisma**, and **TypeScript** throughout.

---

## Monorepo structure

```
Cityrider/
├── apps/
│   ├── web/          # Next.js 15 App Router — staff portal, rider portal, public tracking
│   └── api/          # NestJS REST API — all business logic and data access
├── packages/
│   ├── config/       # Shared ESLint, TSConfig (base / nextjs / nestjs), Prettier
│   ├── types/        # Shared TypeScript interfaces, enums and DTOs
│   ├── database/     # Prisma schema + generated client
│   ├── ui/           # Shared React component library (shadcn-style)
│   └── utils/        # Tracking number generation, Zod validators, formatters
├── turbo.json
├── pnpm-workspace.yaml
└── .env.example
```

---

## Tech stack

| Layer | Technology |
|---|---|
| Package manager | pnpm 12 |
| Monorepo orchestrator | Turborepo 2 |
| Frontend | Next.js 15 (App Router), React 19, Tailwind CSS |
| Data fetching | TanStack Query v5 |
| Forms | React Hook Form + Zod |
| Backend | NestJS 10, Passport JWT |
| Database | PostgreSQL 16 + Prisma 6 |
| Auth | JWT (access 15 min + refresh 7 days) |
| API docs | Swagger / OpenAPI (`/api/docs`) |
| Rate limiting | NestJS Throttler |

---

## Portals

| Portal | URL | Users |
|---|---|---|
| Staff portal | `/dashboard`, `/packages`, `/riders` … | Admin, Manager, Accountant, Dispatcher |
| Rider portal | `/deliveries` | Rider (mobile-friendly) |
| Public tracking | `/track` | Anyone — no login required |

---

## Getting started

### 1. Prerequisites

- Node.js ≥ 20
- pnpm ≥ 12 (`npm install -g --allow-scripts=pnpm pnpm`)
- PostgreSQL 16 running locally (or a connection string)

### 2. Environment

```bash
cp .env.example .env
# Edit DATABASE_URL, DATABASE_URL_UNPOOLED, and JWT_SECRET
```

For Neon, use its pooled connection string for `DATABASE_URL` and direct
connection string for `DATABASE_URL_UNPOOLED`. Prisma uses the pooled URL for
application queries and the direct URL for migrations. `neon deploy` pulls both
variables into `.env`; keep this file out of version control.

For the demo web deployment, set `NEXT_PUBLIC_DEMO_MODE=true`. Live web builds must set
`NEXT_PUBLIC_DEMO_MODE=false` and `NEXT_PUBLIC_API_URL` to the API's absolute URL ending
in `/api/v1`; the build fails if that live API URL is missing or malformed. Demo login,
credentials, and mock data are only enabled in demo mode. The API listens on Render's
`PORT` when available and otherwise falls back to `API_PORT`. API CORS allows the live
and demo Render frontend origins by default in production and `http://localhost:3000` in
development; set `CORS_ORIGINS` to a comma-separated origin list when deploying other
frontends. For a demo web service, set `NEXT_PUBLIC_DEMO_MODE=true` and leave
`NEXT_PUBLIC_API_URL` empty to use demo data. For a live web service, set
`NEXT_PUBLIC_DEMO_MODE=false` and set
`NEXT_PUBLIC_API_URL=https://cityriders-live-api.onrender.com/api/v1`.
MFA is disabled by default so clients can test password sign-in without an authenticator.
Set `MFA_ENABLED=true` on the API to require administrator and dispatcher accounts to
enroll an authenticator and verify it after password sign-in. Set
`NEXT_PUBLIC_MFA_ENABLED=true` on the web app to enable MFA in mock demo mode.
Refresh sessions are stored server-side and can be revoked on logout or password reset; refresh tokens have a fixed expiry and are not silently extended. Deploy the session migration before switching the API to this version. Existing access and refresh tokens do not contain a session ID, so users will need to sign in again after deployment.
TOTP secrets are encrypted using a key derived from `JWT_SECRET`; keep that secret strong
and persistent, because changing it makes existing authenticator secrets unreadable.
The live administrator bootstrap variables create the configured account if it is missing;
they do not reset an existing account's password, role, or status during API restarts.
For the Render API service, run pending migrations before building the API:

```bash
pnpm install --frozen-lockfile && pnpm --filter @cityrider/database db:generate && pnpm --filter @cityrider/database db:migrate:deploy && pnpm --filter @cityrider/api build
```

This applies schema migrations only; it does not seed accounts or data.
Configure the live Paystack webhook URL as `https://cityriders-live-api.onrender.com/api/v1/paystack/webhook`; charge notifications are signature checked and then verified against Paystack before the payment ledger is updated.

### 3. Install dependencies

```bash
pnpm install
```

### 4. Database setup

```bash
pnpm db:migrate        # run migrations
pnpm db:seed           # seed default accounts (see below)
```

### 5. Run all apps in development

```bash
pnpm dev
```

| App | URL |
|---|---|
| Web | http://localhost:3000 |
| API | http://localhost:4000/api/v1 |
| Swagger | http://localhost:4000/api/docs |
| Prisma Studio | `pnpm db:studio` |

---

## Seed accounts (password: `Admin@123`)

| Email | Role |
|---|---|
| admin@cityrider.com | Administrator |
| manager@cityrider.com | Manager |
| dispatcher@cityrider.com | Dispatcher |
| rider@cityrider.com | Rider |

---

## Available scripts

| Script | Description |
|---|---|
| `pnpm dev` | Start all apps in watch mode |
| `pnpm build` | Production build (all apps) |
| `pnpm type-check` | TypeScript type-check (all apps) |
| `pnpm lint` | ESLint across all packages |
| `pnpm format` | Prettier format |
| `pnpm db:generate` | Regenerate Prisma client after schema changes |
| `pnpm db:migrate` | Run Prisma migrations |
| `pnpm db:seed` | Seed default users |
| `pnpm db:studio` | Open Prisma Studio |
| `pnpm clean` | Remove build artefacts |

---

## API endpoints overview

| Resource | Base path |
|---|---|
| Auth | `POST /api/v1/auth/login`, `/refresh`, `/logout` |
| Users | `GET/POST/PATCH /api/v1/users` |
| Packages | `GET/POST /api/v1/packages`, `PATCH /:id/status` |
| Customers | `GET/POST/PATCH /api/v1/customers` |
| Riders | `GET/POST /api/v1/riders`, `GET /riders/active`, `PATCH /:id/status` |
| Assignments | `POST /api/v1/assignments`, `GET /rider/:id`, `GET /package/:id/history` |
| Deliveries | `POST /api/v1/deliveries/:id/status`, `/proof` |
| **Tracking** | `GET /api/v1/track/:trackingNumber` — **public, no auth** |
| Payments | `GET/POST /api/v1/payments`, `PATCH /:id/correct` |
| Expenses | `GET/POST /api/v1/expenses` |
| Reports | `GET /api/v1/reports/packages`, `/riders`, `/financial` |

---

## Package tracking number format

```
CRD-XXXXXXXXXX
```

Generated by `packages/utils/src/tracking.ts` — unique, collision-resistant, includes timestamp and random suffix.

---

## Status workflow

```
REGISTERED → AWAITING_ASSIGNMENT → ASSIGNED → PICKED_UP
                                                    ↓
                                              IN_TRANSIT
                                              ↙        ↘
                                   DELIVERY_ATTEMPTED  DELIVERED
                                   ↙       ↘
                              RETURNED    DELIVERED
```

---

## Development notes

- All shared types live in `packages/types` — never duplicate domain types in apps.
- After editing `packages/database/prisma/schema.prisma`, run `pnpm db:generate`.
- The tracking endpoint (`/api/v1/track/:tn`) is intentionally unauthenticated — it only returns `isCustomerVisible: true` events and no internal fields.
- Financial records include an audit trail — all corrections via `/payments/:id/correct` are traced with `PaymentCorrection` records.
