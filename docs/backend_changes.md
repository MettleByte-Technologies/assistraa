## Signup [done]

- [x] `POST /api/auth/sign-up/email`: validates `termsAccepted === true`, stores `termsAcceptedAt`, sends 6-digit OTP; unverified re-signup resends OTP, verified returns generic response
- [x] `POST /api/auth/email-otp/verify-email`: verifies hashed OTP (300s expiry, 3 attempts), auto-signs in session
- [x] `POST /api/auth/email-otp/send-verification-otp`: enforces 60s cooldown & 5/hr per-email limit; per-IP limits on signup and verify
      Files: `apps/api/src/lib/auth.ts`, `apps/api/src/lib/email.ts`, `apps/api/src/app.ts`
      Notes: Needs review: Better Auth OTP, `onExistingUserSignUp`, and rate-limit hooks.
      Open: Google signup not started.

## Onboarding [done]

- [x] `POST /api/users/onboarding`: requires verified session, returns `409` if Profile exists
- [x] Validates `accountType`, `firstName`, `lastName`, `jobRole`, `industry`, and `ORGANIZATION` fields via `@workspace/shared`
- [x] Single transaction sets `User.name`, creates `Profile`, optional `Organization` + `Member`, personal `"<initials>'s workspace"`, and `WorkspaceMember(SUPER_ADMIN)`, then sends welcome email
      Files: `packages/shared/src/constants/onboarding.ts`, `packages/shared/src/users/onboarding.ts`, `apps/api/src/modules/users/users.router.ts`, `apps/api/src/middlewares/auth.middleware.ts`
      Notes: Kept `/api/users/onboarding` as the single onboarding endpoint.
      Open: None.

## Login [done]

- [x] `POST /api/auth/sign-in/email`: verifies email+password (5/15m per email+IP throttle -> 429), rejects unverified with verification OTP, triggers 2FA login OTP (`twoFactorRedirect: true`, no session yet)
- [x] `POST /api/auth/two-factor/verify-otp` & `/send-otp`: 6-digit hashed OTP (5m expiry, 3 attempts, 60s/5hr per email); creates session on verify; TOTP/backup endpoints blocked
- [x] `GET /api/users/me`: exposes `onboardingCompleted` boolean
      Files: `apps/api/src/lib/auth.ts`, `apps/api/src/lib/email.ts`, `apps/api/src/modules/users/users.service.ts`
      Notes: Needs review: `twoFactor` OTP-only lockdown, `loginLimiter`, and auto-send hook.
      Open: None.

## Forgot / Reset Password [done]

- [x] `POST /api/auth/request-password-reset`: generic 200; emails `${APP_URL}/reset-password?token=<token>` (1h single-use) only if verified; 3/hr email + IP limits
- [x] `POST /api/auth/reset-password`: validates `resetPasswordSchema` (min 8 chars), revokes all sessions, sends password-changed email, returns 400 on invalid/expired/used token
      Files: `apps/api/src/lib/auth.ts`, `apps/api/src/lib/email.ts`, `apps/api/src/app.ts`, `packages/shared/src/auth/auth.schema.ts`
      Notes: Needs review: reset-token handling and session revocation on reset.
      Open: None.

## Workspaces & RBAC [done]

- [x] Added `GET /api/workspaces`, `GET /api/workspaces/:workspaceId` (`404` when hidden), `POST /api/workspaces`, `PATCH /api/workspaces/:workspaceId`, `DELETE /api/workspaces/:workspaceId` (soft delete + default workspace session fallback)
- [x] Moved RBAC to pure `policy.ts` (`can`, `assertCan`, `invitableRoles`, `visibleWorkspacesWhere`) + per-request `loadActor` (`actor.ts`); removed `requireWorkspaceRole` middleware
- [x] Unified onboarding so `INDIVIDUAL` accounts get an internal `Organization` + `Member(SUPER_ADMIN)`
      Files: `apps/api/src/lib/policy.ts`, `apps/api/src/lib/actor.ts`, `apps/api/src/modules/workspaces/`, `apps/api/src/modules/users/users.service.ts`, `packages/shared/src/workspaces/workspaces.schema.ts`
      Notes: Needs review: `policy.ts`, `actor.ts`, `deleteWorkspace`, and pending Prisma migration.
      Open: Prisma migration awaiting backfill approval.

## Invitations Module & Workspace Permissions [done]

- [x] Created `modules/invitations/` (`GET /api/invitations`, `POST /api/invitations/:invitationId/accept`, `POST /api/invitations/:invitationId/reject`, `POST /api/invitations/accept`)
- [x] Added `sendWorkspaceInvitationEmail` in `lib/email.ts` (links to `/workspaces` for existing users, `/signup?email=...` for new users)
- [x] Added `permissions: { canEdit, canDelete }` and `canCreateWorkspace` to `GET /api/workspaces`
      Files: `apps/api/src/modules/invitations/*`, `apps/api/src/lib/email.ts`, `apps/api/src/modules/workspaces/*`, `apps/api/src/app.ts`
      Notes: `POST /api/workspaces/:workspaceId/invitations` delegates to `invitations.service.ts`.
      Open: None.

## Invite Flow Overhaul [done]

- [x] `POST /api/invitations` rejects existing accounts (`409`), enforces DB 20/hr rate limit, sets `type` (`ORG_MEMBER` | `WORKSPACE_GUEST`) server-side, auto-revokes prior `PENDING` invites, and emails `/signup?invite=<token>`
- [x] Added `POST /api/invitations/lookup` (rate-limited, token redacted in Pino, generic `400`), `POST /api/invitations/:id/resend`, and `DELETE /api/invitations/:id` (soft-revoke); removed old accept/reject/received endpoints
- [x] Signup `hooks.before`/`after` force `invitation.email`, link `invitedUserId`, and void pending invites (`EXPIRED`) on non-token signup; `completeOnboarding` handles invite-mode transaction (`InviteLineage` for `ORG_MEMBER`, `WorkspaceMember.role` for `WORKSPACE_GUEST`)
- [x] Added `resolveWorkspaceRole` in `actor.ts` and updated `policy.ts` for `orgId = null` and individual workspace owner-only rules
      Files: `apps/api/src/lib/actor.ts`, `apps/api/src/lib/policy.ts`, `apps/api/src/lib/auth.ts`, `apps/api/src/lib/logger.ts`, `apps/api/src/modules/invitations/*`, `apps/api/src/modules/users/*`, `apps/api/src/modules/workspaces/*`, `packages/shared/src/*`
      Notes: Flagged for human review: token handling, signup email override, onboarding transaction, role caps.
      Open: None.

## Ecommerce foundations [done]

- [x] Added `packages/shared` ecommerce enums/constants (`SALES_CHANNELS`, `CHANNEL_FEE_PERCENTS`, `FULFILLMENT_TYPES`, `STOCK_STATUS_RANGES`), channel/fulfillment Zod refinement, `getStockStatuses`, `parseMoneyToCents`, `formatCents`, `calculateVariantCosts`, and `calculateInventoryValue` with Vitest unit tests
- [x] Added `getAccessibleWorkspace(db, actor, workspaceId)` in `apps/api/src/lib/actor.ts` (`404` via `visibleWorkspacesWhere`, filters `deletedAt`)
- [x] Added `catalog:read` and `catalog:write` to `apps/api/src/lib/policy.ts` and `rbac.test.ts` (allowed for all workspace-visible roles including guests)
      Files: `packages/shared/src/ecommerce/*`, `apps/api/src/lib/actor.ts`, `apps/api/src/lib/policy.ts`, `apps/api/src/lib/rbac.test.ts`, `docs/domain-rules.md`
      Notes: No endpoints, tables, or Prisma models added in Phase 0.
      Open: SKU uniqueness among non-deleted rows, warehouse deletion with stock, lookup deletion rules, Product/Variant schema.

## Catalog lookups [done]

- [x] Added `GET` & `POST` `/api/workspaces/:workspaceId/brands`, `/product-categories`, `/variant-types` (`requireAuth`, `getAccessibleWorkspace`, `resolveWorkspaceRole`, `catalog:read`/`write`)
- [x] Shared lookup helper in `apps/api/src/modules/catalog/catalog-lookup.ts`: escapes LIKE wildcards (`%`, `_`, `\`) for Prisma 7 `contains`, normalizes `name`/`nameKey`, catches `P2002` -> `409` with `error.details = { id, name }`
- [x] Added `AppError.details` / `ApiErrorBody.details` (omitted on `500`s) and `60/min` per-user `POST` rate limit (in-memory store)
      Files: `packages/shared/src/ecommerce/ecommerce.schema.ts`, `packages/shared/src/api/response.ts`, `apps/api/src/modules/{catalog,brands,product-categories,variant-types}/*`
      Notes: No rename/delete endpoints in Phase 1; rate limit store is in memory; `"Unassigned"` (`nameKey = "unassigned"`) is excluded from `GET` lists and rejected on `POST` (reserved for report imports).
      Open: Lookup deletion rules, Product/Variant integration.

## Warehouses [done]

- [x] Added `GET/POST /api/workspaces/:workspaceId/warehouses` and `GET/PATCH/DELETE /:id` (`requireAuth`, `getAccessibleWorkspace`, `resolveWorkspaceRole`, `catalog:read`/`write`)
- [x] Added shared `paginationQuerySchema` / `Paginated<T>`, `WAREHOUSE_STATUSES`, `COUNTRIES` (`US`), and `createWarehouseSchema` / `updateWarehouseSchema` (`null` or `""` clears optional fields on `PATCH`)
- [x] Soft delete via `deletedAt` with `TODO(PHASE-5)` stock check; catches `P2002`/`23505` -> `409` with `error.details = { id, name }`; `60/min` per-user rate limit on writes (in-memory store)
      Files: `packages/shared/src/api/pagination.ts`, `packages/shared/src/warehouses/*`, `apps/api/src/modules/warehouses/*`, `apps/api/src/lib/enum-checks.ts`
      Notes: `s2Code` required on create (meaning unknown, confirm with client); list ordered by `name asc, id asc`.
      Open: Phase 5 stock check before warehouse deletion.

## Products [done]

- [x] Added `/api/workspaces/:workspaceId/products` (`GET`, `GET /skus`, `GET /:id`, `POST`, `PATCH /:id`, `DELETE /:id`, `POST /:id/copy`) with `catalog:read`/`write` and `60/min` write rate limit
- [x] Shared `resolveWorkspaceCatalogAccess` and `isUniqueViolation` in `catalog-lookup.ts` (reused by warehouses and products); `PATCH` locks product row via `SELECT ... FOR UPDATE`
- [x] Single-transaction create (`createMany` variants), full-replacement variant edit/reorder/soft-delete, `calculateVariantCosts` DTO mapping, `P2002` -> `409` `{ field: "sku", sku }`, and isolated `TODO(PHASE-5)` stock status helper
      Files: `packages/shared/src/products/*`, `apps/api/src/modules/products/*`, `apps/api/src/modules/catalog/catalog-lookup.ts`, `apps/api/src/modules/warehouses/warehouses.service.ts`
      Notes: `brandId`, `productCategoryId`, `upc` (12–14 digits), and `variantTypeId` are required; copy preserves `upc` and appends ` (Copy)` / `-COPY(-N)`.
      Open: Phase 5 stock aggregation and variant/product deletion stock checks.

## Media storage [done]

- [x] Added `POST /api/workspaces/:workspaceId/media` (multer memory 5 MB max, 1 file, JPEG/PNG/WebP magic-byte check, 30/min limit, `502` on provider error) and `DELETE /:id` (`409` if attached)
- [x] Added provider-agnostic `ImageStorage` + registry (`apps/api/src/lib/storage/*`, `@imagekit/nodejs` isolated to `imagekit-storage.ts`, wired via `createApp` factory) and attached `imageAssetId` to Product/Variant DTOs
- [x] Added hourly `pg-boss` job `media-orphan-cleanup` (batch 200, >24h unattached, atomic `updateMany` claim)
      Files: `packages/shared/src/media/*`, `apps/api/src/lib/storage/*`, `apps/api/src/modules/media/*`, `apps/api/src/jobs/handlers/media-orphan-cleanup.ts`
      Notes: DB stores `provider` + `storageKey` + `providerFileId` (never URLs); URLs (`160px` thumb, `1200px` max) are built on read.
      Open: None.

## Product FAQs & Content [done]

- [x] Added optional `faqs` (max 20, plain text `question` 1..300 / `answer` 1..2000) and `content` (`title`, `subtitle`, `about`, `description`, `aplusContent`, `keywords`) to `POST`/`PATCH /products`, `GET /products/:id`, and `POST /products/:id/copy`
- [x] Server-side `DOMPurify` + `jsdom` factory (`product-content.sanitizer.ts`) sanitizes HTML on write inside the transaction, enforces tag/attribute allowlists and `http`/`https`/`mailto` links, and validates visible-text & 20k sanitized HTML limits
- [x] Scoped `256kb` JSON body limit exclusively to `POST`/`PATCH` product routes (`100kb` elsewhere), returning `413 PAYLOAD_TOO_LARGE` on oversize payloads
      Files: `packages/shared/src/products/{product-content,keywords-csv,products.schema}.ts`, `apps/api/src/modules/products/{product-content.sanitizer,products.service,products.controller,products.routes}.ts`, `apps/api/src/{app,middlewares/error-handler}.ts`
      Notes: Edit mode sends full `faqs` and `content` (last write wins; omitted `content` leaves existing content untouched).
      Open: AI generation for FAQs, content, and keywords is out of scope.

## Reports foundations (R0) [done]

- [x] Added `FBM` to `FULFILLMENT_TYPES` (`DROPSHIP`, `FBA`, `FBM`, `WFS`), relaxed `isFulfillmentAllowed` to `true` (keeping call sites), and updated `ProductDetailDto.upc` to `string | null` (API/wizard input schemas still require 12–14 digits)
- [x] Added `packages/shared/src/reports/*` (`REPORT_STATUSES`, `REPORT_IMPORT_LIMITS`, `reportLineQuantitySchema`, `reportFixedExpenseInputSchema`, `reportSummaryInputSchema`, `isCancelledStatus`, `lineSign`, `calculateReportVariantUnitCost`, `calculateLineTotals`, `calculateReportTotals` with `BigInt` sums)
- [x] Added streaming deterministic benchmark CSV generator `apps/api/src/scripts/generate-report-csv.ts` (excluded from `tsup` build, writes only to `tmp/`) and unit tests
      Files: `packages/shared/src/reports/*`, `packages/shared/src/ecommerce/{ecommerce.enums,ecommerce.schema,ecommerce.margin}.ts`, `packages/shared/src/products/products.schema.ts`, `apps/api/src/scripts/{generate-report-csv,seed-products-dev}.ts`
      Open: Report routes and CSV import come in later tasks.

## Reports R1 [done]

- [x] Added `/api/workspaces/:workspaceId/reports` (`POST /`, `GET /:reportId`, `POST /:reportId/imports` 10/hr, `PUT /:reportId/imports/:importId/file` raw stream, `GET /:reportId/imports/:importId` exempt from global 300/15m limiter, `POST .../cancel`, `GET/PUT .../missing-skus`, `POST .../missing-skus/skip`, `POST .../finalize`)
- [x] Streaming `csv-parse` (`bom: true`, `max_record_size: 64KB`, UTF-16/NUL guard) -> `UNNEST` staging (`2,000`/batch); `pg-boss` finalize (`pg_try_advisory_xact_lock`, `ANALYZE`d `ON COMMIT DROP` temp tables — avoids 197.9M-row `Nested Loop` per `EXPLAIN`) + 10m stale sweeper
      Files: `packages/shared/src/reports/*`, `apps/api/src/modules/reports/*`, `apps/api/src/jobs/{boss,handlers/report-import-finalize,handlers/report-import-cleanup}.ts`, `apps/api/src/scripts/bench-report-import.ts`, `apps/api/vitest.db.config.ts`
      Notes: `server.requestTimeout` raised globally to 10m (`600_000`ms); reverse proxies should keep short timeouts except on `PUT .../file`. Future CSV exports must neutralize `=`, `+`, `-`, `@`.
      Open: Report totals, order list endpoints, deletion, and export come in later tasks.

## Reports list [done]

- [x] Added `GET /api/workspaces/:workspaceId/reports` (`report:read`, `listReports`) with search (`escapeLikePattern`), channel filter, date-range overlap filter, `name`/`createdAt` sorting (stable `id` tie-breaker), and `totals: null`
- [x] Added shared `REPORT_SORT_FIELDS`, `reportListQuerySchema` (`paginationQuerySchema`, `rangeFrom`/`rangeTo` both-or-neither & ordered), `ReportTotalsDto`, `ReportListItemDto`, and `apps/api/src/scripts/seed-reports-dev.ts` (`NODE_ENV=development`, `--cleanup`)
      Files: `packages/shared/src/reports/{reports.schema,reports.test}.ts`, `apps/api/src/modules/reports/{reports.service,reports.controller,reports.routes,reports.db.test}.ts`, `apps/api/src/scripts/seed-reports-dev.ts`
      Notes: Constant 4 Prisma queries per page of 20; existing `[workspaceId, createdAt]` index reused.
      Open: Real totals, report creation wizard, view/delete/export come in later tasks.

## Review Orders (R3) [done]

- [x] Extended `ReportDto` with `latestImport` (`{ id, status } | null`) and added `GET /api/workspaces/:workspaceId/reports/:reportId/orders` (paged, `search`, `statusKey` filter, `orderDateFrom/To`, 4 sort keys + `id` tie-break, `LEFT JOIN variant` & `report_variant_cost` on page rows only)
- [x] Added `GET .../orders/summary` (4 parallel queries with `GROUP BY orderId` & `EXISTS` on `report_order_line`, safe-int checked `bigint` sums) and `DELETE .../orders/:lineId` (`report:write`, `DRAFT` + `latestImport.status === COMPLETED` -> `409` otherwise, frees unique key & cleans orphan `report_variant_cost`)
      Files: `packages/shared/src/reports/{reports.schema,reports.test}.ts`, `apps/api/src/modules/reports/{reports.orders,reports.service,reports.controller,reports.routes,reports.db.test}.ts`
      Notes: `unitTotalCostCents` / `lineCostCents` / `cogsMissing` computed in TypeScript via `calculateReportVariantUnitCost` / `calculateLineTotals` (0/0/true if cost snapshot missing).
      Open: Step 3 cost editing, fixed costs, and report totals/export come in later tasks.

## Verify Costs (R4) [done]

- [x] Added `GET /reports/:reportId/costs`, `GET .../costs/summary`, and `PATCH .../costs/:variantId` (`600/5m` per-user limit, `DRAFT` + `COMPLETED` import only, single-`UPDATE` partial fields, last write wins)
- [x] 2,000-variant benchmark (`assistra_test`, 97,037 lines): list p1 `25.1 ms`, last p40 `20.0 ms`, `units` sort `50.4 ms`, search `8.4 ms`, `missingOnly` `13.3 ms`, summary `76.2 ms`, `PATCH` `13.8 ms`
      Files: `packages/shared/src/reports/{reports.calc,reports.schema,reports.test}.ts`, `apps/api/src/modules/reports/{reports.costs,reports.controller,reports.routes,reports.costs.db.test}.ts`

## Fixed Costs, Complete & Delete (R5) [done]

- [x] Migrated `Report` (`canadaProfitsCents`, `reimbursementsInputCents`, nullable `BigInt` snapshot totals + `netProfitPercentHundredths`, `doneAt`) and `ReportFixedExpense` (`(reportId, createdAt)` index); added `fixed-expenses` CRUD, `PATCH /summary-inputs`, `GET /summary`, `POST /complete`, and `DELETE /:reportId`
- [x] Added `FOR UPDATE` (`complete`, `delete`, `fixed-expense` create) / `FOR SHARE` (draft writes) row locks, `NUMERIC` SQL sums with safe-integer checks, post-finalize `ANALYZE` on `report_order_line`/`report_variant_cost`, and `DONE` snapshot totals on `GET /reports`
      Files: `apps/api/prisma/{schema.prisma,migrations/20261216104915_*}`, `packages/shared/src/reports/reports.schema.ts`, `apps/api/src/modules/reports/{reports.summary,reports.costs,reports.orders,reports.service,reports.finalize,reports.controller,reports.routes,reports.summary.db.test}.ts`
      Notes: `fn_create_report_import`, `fn_insert_report_import_rows_batch`, `fn_finalize_report_import`, `fn_delete_report_order_line`, `fn_patch_report_variant_cost`, `fn_complete_report`, and `fn_delete_report` (`20261224134000_add_report_stored_functions`) handle DB mutations inside transactions.

## Reports R6 (Exports) [done]

- [x] Added `POST /api/workspaces/:workspaceId/reports/:reportId/export/:format/ticket` (`report:read`, `DONE` only, 10/min per-user limit, 2/user & 4/process CSV concurrency check) and `GET /api/exports/download/:token` (30/min IP limit, 5m timeout, exempt from global 300/15m limiter, single-use HMAC-SHA256 60s token)
- [x] CSV streams inside one `REPEATABLE READ READ ONLY` transaction (5,000-row keyset batches, BOM, CRLF, formula neutralization on text only, `assertStatementConsistency` before first byte, post-stream count check); PDF uses `pdfkit@0.21.0` (`StandardFont` `Helvetica`/`Helvetica-Bold`, `#2c7381`, `logo.png` copied to `dist/assets`)
- [x] `pdfkit` built-in fonts do not use `EmbeddedFont.embedProgram()` (`CVE-2026-151173`); re-check `pdfkit` advisory `CVE-2026-151173` for a fixed release (2026-12-17)
      Files: `packages/shared/src/reports/reports.export*.ts`, `apps/api/src/{lib/assets,app,index}.ts`, `apps/api/src/modules/reports/{reports.export,reports.export-tickets,reports.pdf,reports.controller,reports.routes}.ts`
      Notes: Ticket store is in-memory (single instance) — an API restart invalidates all unconsumed tickets; multi-instance deployments require a shared store (Redis `GETDEL` or Postgres `DELETE ... RETURNING`). `noExternal: ["@workspace/shared"]` bundles workspace TS sources in `tsup`.

## Margin [done]

- [x] Added `/api/workspaces/:workspaceId/margin` (`GET`, `GET /export`, `PATCH /:variantId`, `POST /bulk/update`, `POST /bulk/delete`, `POST /:variantId/copy`) with `catalog:read`/`catalog:write` and a 60/min write limit
- [x] Rows join active variants to product/brand; filters brand/ASIN/product/SKU/exact COGS; sort SKU/product name/selling price/updated; DTO reuses `calculateVariantCosts`
- [x] Bulk update sets variant selling price and parent-product brand; bulk delete soft-deletes variants; copy uses `-COPY`/`-COPY-N` SKUs; export streams the shared CSV builder
      Files: `packages/shared/src/margin/*`, `apps/api/src/modules/margin/*`, `apps/api/src/modules/workspaces/workspaces.routes.ts`
      Notes: No migration; single delete reuses bulk delete with one id.
      Open: CSV import deferred.

## Inventory [done]

- [x] Added `/api/workspaces/:workspaceId/inventory` (`GET`, `GET /export`, `PATCH /:variantId`, `POST /bulk/update`, `POST /bulk/delete`) with `catalog:read`/`catalog:write` and a 60/min write limit
- [x] List returns every non-deleted warehouse (ACTIVE + INACTIVE) as dynamic columns with zero-filled stock maps, total stock and `salesPrice * totalStock` value; filters brand/ASIN/product/SKU
- [x] Stock writes upsert per variant x warehouse (`createMany(skipDuplicates)` + `updateMany`) and can change the parent product fulfillment; bulk delete soft-deletes variants
- [x] `DELETE /warehouses/:id` now returns `409` while the warehouse has stock (`quantity > 0`)
      Files: `packages/shared/src/inventory/*`, `apps/api/src/modules/inventory/*`, `apps/api/src/modules/warehouses/warehouses.service.ts`
      Notes: Fulfillment lives on the product, so editing it from one variant changes all its variants.
      Open: None.

## Reports live performance & optimization [done]

- [x] Added `AsyncLocalStorage` `dbQueries`/`dbMs` pool instrumentation (`lib/db-metrics.ts`), `pg.Pool` tuning + `DEFAULT_TX_OPTIONS` (`{ maxWait: 10_000, timeout: 30_000 }`), and `REPORT_FINALIZE_TX_TIMEOUT_MS` (`300_000` default, `tx` timeout = `txTimeoutMs + 15_000` so Postgres rolls back cleanly before `P2028`)
- [x] Collapsed `resolveWorkspaceCatalogAccess` to 1 SQL query (`policy.ts`); rewrote `completeReport` (`<= 5` queries) and hot draft writes as single-statement CTEs (`<= 2` queries); moved `REPORT_IMPORT_FINALIZE` worker (`localConcurrency: 2`) to dedicated direct DB pool (`resolvedDirectUrl`), converted `CREATING_PRODUCTS` to pure SQL (`uuidv7()` + `sqlNormalizeFulfillment`), exposed `WAITING_FOR_LOCK`, and kept `FAILED` finalize staging rows for 1h
- [x] Added streaming live byte/row progress (`REPORT_INGEST_BATCH_SIZE = 5_000`, `activeIngestProgress`, `processedBytes`/`totalBytes`), Better Auth `cookieCache` (`maxAge: 90`, `strategy: "compact"` + `bumpSessionCacheVersion`), CORS `maxAge: 86_400`, `trust proxy` (`3` hops in prod), and optional `COOKIE_DOMAIN` subdomain cookies
      Files: `apps/api/src/{app,config/env,jobs/{boss,handlers/report-import-cleanup},lib/{auth,db-metrics,policy,prisma},middlewares/require-auth}.ts`, `apps/api/src/modules/catalog/catalog-lookup.ts`, `apps/api/src/modules/reports/*`
      Notes: Multi-instance API would need shared cookie-cache invalidation or waiting up to 90s. 100K benchmark (local `_test` DB, 20K SKUs): Run 1 ingest `4.8s` + finalize `13.2s`, Run 2 `4.7s` + `4.2s`.
