---

## trigger: always_on

# Assistra core rules

Bubble.io app being rebuilt in code. The owner is learning React and Node: clarity over speed.

## How to work

- One step at a time; only what the task asks. Ask before assuming a requirement.
- Explain why and how briefly (2-3 lines).
- Never run git commit or git push. Install only packages named in the task.
- If a command fails twice, stop and report the exact error. Never disable lint rules to pass.
- Examples: docs/patterns.md. Business rules (signup, OTP, roles, visibility): docs/domain-rules.md. Read them only when relevant.

## Stack

pnpm 12 + Turborepo, Node 26, strict TypeScript, scope @workspace/*. Web: Next.js App Router, shadcn (Base UI), TanStack Query, Axios, React Hook Form, Zod, Better Auth client. API: Express 5, Prisma 7, PostgreSQL, Zod, Better Auth, pg-boss, Pino. Biome only (tabs, LF). Luxon for dates, Intl.NumberFormat for currency, money as integer minor units or Decimal.

## Structure

apps/api, apps/web, packages/ui (all shadcn), packages/shared (all shared Zod), packages/typescript-config, docs/. No new top-level folders. Detailed trees are in the api, web and shared rules.

## Always

- Imports are extensionless. No any, no empty catch, no casts to silence types.
- Read env only through config/env.ts (api) or lib/env.ts (web). Update .env.example (placeholders only) when adding a variable.
- Use the Pino logger, never console.log. Never log passwords, tokens or OTPs.
- Authorization is enforced in the API on every route. Payments, auth, OTP, sessions, permissions, webhooks and data deletion need a human review note in the result.
- The dev-only OTP stub must be disabled unless NODE_ENV is development, and the app must fail to start if it is enabled in production.
- After finishing a module, update only its section in docs/backend_changes.md, frontend_changes.md or database_changes.md (10 lines max: endpoints/files, decisions, open items).
- If pnpm shows ERR_PNPM_IGNORED_BUILDS, run pnpm approve-builds and allow only the packages named.

## Checks and report

From the root before finishing: pnpm install, lint, typecheck, test, build (pnpm format fixes style). Final report: files created, changed, deleted, dependencies added, command results, decisions needed.
