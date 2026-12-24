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

## Products & Variants [done]

- [x] Added `SalesChannel` (`AMAZON`, `SHOPIFY`, `WALMART`) and `FulfillmentType` (`DROPSHIP`, `FBA`, `WFS`) enums, `Product` (`product`) and `Variant` (`variant`) models (`id` UUID v7, `productCategoryId`, `upc`, `variantTypeId` required)
- [x] Added indexes on `product` `(workspaceId, deletedAt)`, `(workspaceId, brandId)`, `(workspaceId, fulfillment)` and `variant` `(productId)`, `(workspaceId, deletedAt)`, plus partial unique index `variant_workspaceId_skuKey_active_key` on `("workspaceId", "skuKey") WHERE "deletedAt" IS NULL`
- [x] Applied migration `20261211125938_add_products_and_variants` and regenerated Prisma client
      Files: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261211125938_add_products_and_variants/migration.sql`, `apps/api/src/lib/enum-checks.ts`
      Notes: Keep `--create-only` safeguard for `variant_workspaceId_skuKey_active_key`. Deleting a `Brand`, `ProductCategory`, or `VariantType` in a later phase must check for referencing `Product`/`Variant` rows (`onDelete: Restrict`).
      Open: None.

## Media Storage [done]

- [x] Added `MediaAsset` (`media_asset`) model (`id` UUID v7, `workspaceId` FK Cascade, `provider`, `storageKey`, `providerFileId?`, `mimeType`, `sizeBytes`, `width?`, `height?`, `createdById` FK User, `deletedAt?`) with index `(workspaceId, deletedAt)`
- [x] Added nullable `imageAssetId` (`onDelete: SetNull`) to `Product` and `Variant`
- [x] Applied migration `20261214070747_add_media_asset` and regenerated Prisma client
      Files: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261214070747_add_media_asset/migration.sql`
      Notes: Stores `provider`, `storageKey`, and `providerFileId` instead of full URLs so providers can coexist or migrate without breaking existing rows.
      Open: None.

## Product FAQs & Content [done]

- [x] Added `ProductFaq` (`product_faq`: `id`, `productId` FK Cascade, `question`, `answer`, `position`, index `(productId, position)`)
- [x] Added `ProductContent` (`product_content`: `productId` PK & FK Cascade, `title?`, `subtitle?`, `about?`, `description?`, `aplusContent?`, `keywords String[]`, `updatedAt`)
- [x] Applied migrations `20261214094451_add_product_faq` and `20261214101000_add_product_content` and regenerated Prisma client
      Files: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261214094451_add_product_faq/migration.sql`, `apps/api/prisma/migrations/20261214101000_add_product_content/migration.sql`
      Notes: `Product.description` (Step 1 plain-text brief) is separate from `ProductContent.description` (Step 2 sanitized HTML).
      Open: None.

## Reports foundations (R0) [done]

- [x] Added `FBM` to `FulfillmentType` enum (`20261215120000_add_fbm_fulfillment_type`)
- [x] Made `Product.upc` nullable (`20261215120317_product_upc_nullable`) for future report imports
- [x] Added `.gitattributes` LF rule for `apps/api/prisma/migrations/**/*.sql`
      Files: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261215120000_add_fbm_fulfillment_type/migration.sql`, `apps/api/prisma/migrations/20261215120317_product_upc_nullable/migration.sql`, `.gitattributes`
      Notes: No Report tables created in R0.
      Open: Report tables come in later tasks.

## Reports R1 [done]

- [x] Added `ReportStatus`, `ReportImportStatus`, `ReportImportRowState`, `Report`, `ReportImport` (with `multiPriceSkus`), `ReportImportRow`, `ReportOrderLine`, `ReportVariantCost`, and `product (workspaceId, asin)` index (`20261215131826_add_reports_tables`, `20261216050301_add_report_import_multi_price_skus`)
      Files: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261215131826_add_reports_tables/migration.sql`, `apps/api/prisma/migrations/20261216050301_add_report_import_multi_price_skus/migration.sql`, `apps/api/src/lib/enum-checks.ts`
      Notes: Product-name matching is done at query time into an `ANALYZE`d temp table; if a workspace grows past hundreds of thousands of products it should become a stored key. All SQL `SUM`s cast to `bigint`.
      Open: Report deletion (later task) hard-deletes `report_order_line` rows.

## Inventory Stock [done]

- [x] Added `Stock` (`stock`) model (`id` UUID v7, `workspaceId`/`variantId` FK Cascade, `warehouseId` FK Restrict, `quantity`, timestamps) with `@@unique([variantId, warehouseId])` and a `(workspaceId, warehouseId)` index
- [x] Hand-added `CHECK ("quantity" >= 0)` to the create-only migration and applied `20261218091151_add_stock`
      Files: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261218091151_add_stock/migration.sql`
      Notes: Rows may stay at `quantity = 0`; warehouse deletion is guarded on `quantity > 0`.
      Open: None.

## Reports Stored Functions [done]

- [x] Added PgBouncer-safe PostgreSQL functions `fn_create_report_import`, `fn_insert_report_import_rows_batch`, `fn_finalize_report_import`, `fn_delete_report_order_line`, `fn_patch_report_variant_cost`, `fn_complete_report`, and `fn_delete_report` (`20261224134000_add_report_stored_functions`)
      Files: `apps/api/prisma/migrations/20261224134000_add_report_stored_functions/migration.sql`
      Notes: Transaction-scoped locks (`pg_try_advisory_xact_lock`, `FOR UPDATE`, `FOR SHARE`) and `ON COMMIT DROP` temp tables with `SET search_path = ''`.
      Open: Run `prisma migrate deploy` and `test:db` against target Postgres.
