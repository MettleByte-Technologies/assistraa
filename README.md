# Assistra

Turborepo monorepo for Assistra (`apps/web`, `apps/api`, `packages/shared`, `packages/ui`, `packages/icons`).

## Prerequisites

- **Node.js** `>= 26`
- **pnpm** `12.x` (`corepack enable` or `npm i -g pnpm@12.11.2`)
- **PostgreSQL** `15+` running locally (with a database named `assistra`)

## Monorepo Structure

```text
apps/
  api/        Express 5 + Prisma 7 + Better Auth + Nodemailer backend (port 4000)
  web/        Next.js App Router + Tailwind CSS v4 + shadcn/ui frontend (port 3000)
packages/
  icons/      Generated React icon components (@assistra/icons)
  shared/     Shared Zod schemas, enums, and constants (@workspace/shared)
  ui/         Shared shadcn/ui components (@workspace/ui)
```

---

## Local Setup (Step by Step)

### 1. Install dependencies

From the repository root:

```bash
pnpm install
```

### 2. Generate custom icons (`@assistra/icons`)

`packages/icons/src/` is generated from `packages/icons/svg/` and is gitignored. Generate it before running typechecks, builds, or dev servers:

```bash
pnpm --filter @assistra/icons generate
```

### 3. Configure environment variables

Copy the example env files and fill in your local values (never commit `.env` files):

```bash
# Linux / macOS
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env

# Windows PowerShell
Copy-Item apps/api/.env.example apps/api/.env
Copy-Item apps/web/.env.example apps/web/.env
```

In `apps/api/.env`, set:

- `DATABASE_URL` — your local PostgreSQL connection string (e.g. `postgresql://postgres:<your-password>@localhost:5432/assistra`)
- `BETTER_AUTH_SECRET` — a random secret of at least 32 characters (e.g. `openssl rand -hex 32`)
- `RESEND_API_KEY`, `RESEND_FROM_EMAIL` — Resend credentials for transactional emails (OTP, welcome, invitations, purchase orders)

### 4. Run database migrations & generate Prisma client

```bash
pnpm --filter @workspace/api db:migrate
pnpm --filter @workspace/api db:generate
```

### 5. Start the development servers

Start both `apps/web` and `apps/api` from the root:

```bash
pnpm dev
```

Or run them individually:

```bash
# Backend API (http://localhost:4000)
pnpm --filter @workspace/api dev

# Frontend Web (http://localhost:3000)
pnpm --filter web dev
```

---

## Common Commands

```bash
# Typecheck all packages
pnpm typecheck

# Run tests
pnpm test

# Build all apps and packages
pnpm build

# Lint and format with Biome
pnpm lint
pnpm format
```

## Adding shadcn/ui Components

All shadcn components live in `packages/ui/src/components`. Run from the root or `apps/web`:

```bash
pnpm dlx shadcn@latest add button -c apps/web
```

Import them in `apps/web`:

```tsx
import { Button } from "@workspace/ui/components/button";
```
