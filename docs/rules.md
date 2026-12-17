# Assistra Rules

## Working rules

- Work step by step. Stop after each step and summarize.
- Do only what is asked. Do not add extra features, UI, or docs.
- If context is missing, ask. Do not assume.
- Prefer production-ready solutions over quick hacks.
- Read this file and only the relevant change file before starting a task.
- Ecommerce requirements reference: `docs/ECommerce_Except_PO_and_Reports.md`.
- Reports requirements reference: `docs/Reports_Module.md`.
- Real-Postgres integration tests (`apps/api/src/modules/reports/*.db.test.ts`) run against a dedicated `*_test` database (`apps/api/.env.test`, `assistra_test`; `test:db` refuses to run unless the DB name ends with `_test`). Setup: `CREATE DATABASE assistra_test;` then `pnpm --filter @workspace/api exec node --env-file=.env.test -e "import { execSync } from 'node:child_process'; execSync('pnpm exec prisma migrate deploy', { stdio: 'inherit' });"`.
- Pre-commit checks (no CI configured): `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm --filter @workspace/api test:db`, `pnpm build`, and start the built API (`node apps/api/dist/index.js`) to verify startup/assets.
- After finishing a module, update only that module's section in
  docs/backend_changes.md, frontend_changes.md or database_changes.md
  (10 lines max: endpoints/files, decisions, open items).
- Auth, OTP, sessions, invites and permission logic must be flagged for human review.

## Stack

- Monorepo: backend, frontend, packages/db (Prisma + Postgres), packages/shared, packages/icons.
- Auth: Better Auth. All ids are UUID v7 (@db.Uuid).
- Industry and job role are stored as string slugs, validated against constants in packages/shared. No enums or tables.

## Account types & Invitations

- `INDIVIDUAL`: no `Organization` (`orgId = null`); one personal workspace (`isPersonal = true`, `orgId = null`). Cannot create or delete workspaces. Can only invite `ADMIN` or `USER` into their own workspace (`WORKSPACE_GUEST`).
- `ORGANIZATION`: has an `Organization` and `Member` row. Can manage workspaces and invite `ORG_MEMBER` users. `SUPER_ADMIN` can invite any role; `ADMIN` can invite `ADMIN` or `USER`.
- Every user gets a personal workspace named `"<initials>'s workspace"` (`isPersonal = true`) on onboarding. It cannot be created or deleted manually.
- Invitations are for **non-existing Assistra accounts only** (`409` if email already has an account). `Invitation.type` (`ORG_MEMBER` | `WORKSPACE_GUEST`) is set by the server from the inviter's account type.
- Invite tokens are 32 random bytes, stored hashed, single-use, expire in 7 days, and link to `${APP_URL}/signup?invite=<token>`. Signup locks email to the invitation; invitees skip the account-type onboarding step.

## Roles (stored on Member.role; WorkspaceMember.role for guests)

- `SUPER_ADMIN`, `ADMIN`, `USER`. Org roles live on `Member.role`; `WORKSPACE_GUEST` roles in an individual's workspace live on `WorkspaceMember.role`.
- `USER`: cannot create or delete workspaces; can edit only their own.
- `ADMIN`: can create, edit, delete workspaces; can invite `ADMIN` or `USER` and remove visible users below `SUPER_ADMIN`.
- `SUPER_ADMIN`: everything in the organization, including changing member roles and workspace access.
- Individual workspace owner-only rule: only the owner of an individual workspace can invite, remove members, rename, or delete it. Guests cannot, even as `ADMIN`.
- Nobody can change their own role. An organization must always keep at least one `SUPER_ADMIN`.
- All permission checks run server-side in `lib/policy.ts` (`can()`) using `resolveWorkspaceRole()` in `lib/actor.ts`.

## Workspace visibility

- `SUPER_ADMIN` (org): all workspaces in the organization.
- `ADMIN` (org): workspaces they are a member of, plus personal workspaces of descendants in `InviteLineage`.
- `USER` / `INDIVIDUAL`: workspaces they are a member of (`WorkspaceMember`).

## OTP

- 6 digits, expires in 5 minutes, stored hashed, 3 wrong attempts invalidate it.
- Resend cooldown 60s and max 5 per hour per email, enforced on the server.
- Signup with an existing unverified email resends an OTP. A verified email gets a generic response (no account enumeration).
- Email sending (nodemailer) never blocks the request and never throws to the caller.

## Navigation preferences

- Store only hidden nav keys per user (UserNavPreference.hidden). Hiding a parent hides its children.
- Keys are stable and separate from labels. SUPPORT and the user popover items are not toggleable.
- Hiding is cosmetic only, not access control.
