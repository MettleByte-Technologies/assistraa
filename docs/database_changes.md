## User Terms Acceptance [done]

- [x] Added `termsAcceptedAt DateTime?` to `User` in `apps/api/prisma/schema.prisma`
- [x] Applied migration `20261208120631_add_user_terms_accepted_at` and regenerated Prisma client
      Files: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261208120631_add_user_terms_accepted_at/migration.sql`
      Notes: All Better Auth IDs remain UUID v7 (`@db.Uuid`).
      Open: None.

## Two-Factor Auth [done]
- [x] Added `twoFactorEnabled Boolean @default(true)` on `User` and `TwoFactor` model (`@db.Uuid` UUID v7)
- [x] Applied migration `20261209053557_add_two_factor` and regenerated Prisma client
Files: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261209053557_add_two_factor/migration.sql`
Notes: Defaulting `twoFactorEnabled` to `true` enables Email OTP for every user on login.
Open: None.


## Member Role & Workspace Soft Delete [done]
- [x] Applied migration `20261210130000_member_role_and_workspace_soft_delete`: added `Member.role`, dropped `WorkspaceMember.role`, made `Profile.orgId` / `Workspace.orgId` / `Invitation.orgId` non-null, added `Workspace.deletedAt`
Files: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261210130000_member_role_and_workspace_soft_delete/migration.sql`
Notes: Backfilled `INDIVIDUAL` users with internal orgs (`SUPER_ADMIN`), org owners as `SUPER_ADMIN`, and other members from highest `WorkspaceMember.role` (default `USER`).
Open: None.


## Invitation Rejected Timestamp [done]
- [x] Added `rejectedAt DateTime?` to `Invitation` in `apps/api/prisma/schema.prisma`
- [x] Applied migration `20261210143000_add_invitation_rejected_at` and regenerated Prisma client
Files: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261210143000_add_invitation_rejected_at/migration.sql`
Notes: Enables `PENDING` / `ACCEPTED` / `REJECTED` status derivation for received invitations.
Open: None.

## Invite Flow Overhaul [done]
- [x] Applied migration `20261210184500_invite_flow_overhaul`: added `InvitationType` (`ORG_MEMBER`, `WORKSPACE_GUEST`), `InvitationStatus` (`PENDING`, `ACCEPTED`, `EXPIRED`, `REVOKED`), `InvitationWorkspace`, `InviteLineage`, `WorkspaceMember.role`, and nullable `orgId` on `Profile`/`Workspace`/`Invitation`
- [x] Migrated `INDIVIDUAL` users off internal orgs (`orgId = NULL`, `WorkspaceMember.role = 'SUPER_ADMIN'`), backfilled `InviteLineage` from `Profile.invitePath`, marked existing invitations `EXPIRED`, and dropped `Profile.invitePath` / `Invitation.workspaceId` / `Invitation.rejectedAt`
Files: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261210184500_invite_flow_overhaul/migration.sql`
Notes: All IDs remain UUID v7 (`@db.Uuid`).
Open: None.

## Catalog Lookups [done]
- [x] Added `Brand` (`brand`), `ProductCategory` (`product_category`), and `VariantType` (`variant_type`) models (`id` UUID v7, `workspaceId` FK Cascade, `name`, `nameKey`, `createdById` FK `User`, `createdAt`)
- [x] Enforced `@@unique([workspaceId, nameKey])` (lowercase normalized name) and `@@index([workspaceId, name])`; no `deletedAt` in Phase 1
- [x] Applied migration `20261211102323_add_catalog_lookups` and regenerated Prisma client
Files: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261211102323_add_catalog_lookups/migration.sql`
Notes: Migration also dropped leftover default on `invitation.updatedAt`.
Open: Lookup deletion rules in later phase.

## Warehouses [done]
- [x] Added `WarehouseStatus` enum (`ACTIVE`, `INACTIVE`) and `Warehouse` (`warehouse`) model (`id` UUID v7, `workspaceId` FK Cascade, `s2Code`, address/contact fields, `deletedAt?`)
- [x] Added indexes `(workspaceId, deletedAt)` and `(workspaceId, status)`, plus raw SQL partial unique index `warehouse_workspaceId_nameKey_active_key` on `("workspaceId", "nameKey") WHERE "deletedAt" IS NULL`
- [x] Applied migration `20261211111550_add_warehouse` and regenerated Prisma client
Files: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261211111550_add_warehouse/migration.sql`
Notes: Prisma 7 does not support partial `WHERE` predicates in `schema.prisma`; always create future migrations with `--create-only` and remove any generated `DROP INDEX "warehouse_workspaceId_nameKey_active_key"` before applying.
Open: None.
