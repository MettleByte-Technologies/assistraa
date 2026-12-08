# Assistra Rules

## Working rules

- Work step by step. Stop after each step and summarize.
- Do only what is asked. Do not add extra features, UI, or docs.
- If context is missing, ask. Do not assume.
- Prefer production-ready solutions over quick hacks.
- Read this file and only the relevant change file before starting a task.
- After finishing a module, update only that module's section in
  docs/backend_changes.md, frontend_changes.md or database_changes.md
  (10 lines max: endpoints/files, decisions, open items).
- Auth, OTP, sessions, invites and permission logic must be flagged for human review.

## Stack

- Monorepo: backend, frontend, packages/db (Prisma + Postgres), packages/shared, packages/icons.
- Auth: Better Auth. All ids are UUID v7 (@db.Uuid).
- Industry and job role are stored as string slugs, validated against constants in packages/shared. No enums or tables.

## Account types

- INDIVIDUAL: one personal workspace. Cannot create or delete workspaces. Can invite ADMIN or USER only.
- ORGANIZATION: can manage workspaces and invite users. SUPER_ADMIN can invite any role.
- Every user gets a personal workspace named "<initials>'s workspace" (isPersonal = true) on onboarding. It cannot be created or deleted manually.

## Roles (stored on WorkspaceMember.role)

- SUPER_ADMIN, ADMIN, USER. Roles only limit workspace, organization and invite actions. Every user sees every sidebar item.
- USER: cannot create or delete workspaces; can edit only their own.
- ADMIN: can create, edit, delete workspaces; can invite and remove users (not SUPER_ADMIN).
- SUPER_ADMIN: everything, including changing member roles and workspace access.
- Nobody can change their own role. An invite cannot grant a role above the inviter's.
- An organization must always keep at least one SUPER_ADMIN.
- All permission checks run server-side in one can() policy module.

## Workspace visibility

- SUPER_ADMIN: all workspaces in the organization.
- ADMIN: workspaces they are a member of, plus personal workspaces of everyone in their invite subtree (transitive).
- USER: workspaces they are a member of.

## OTP

- 6 digits, expires in 5 minutes, stored hashed, 3 wrong attempts invalidate it.
- Resend cooldown 60s and max 5 per hour per email, enforced on the server.
- Signup with an existing unverified email resends an OTP. A verified email gets a generic response (no account enumeration).
- Email sending (nodemailer) never blocks the request and never throws to the caller.

## Navigation preferences

- Store only hidden nav keys per user (UserNavPreference.hidden). Hiding a parent hides its children.
- Keys are stable and separate from labels. SUPPORT and the user popover items are not toggleable.
- Hiding is cosmetic only, not access control.
