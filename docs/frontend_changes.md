## Signup & Login UI [done]

- [x] Typography scale (`.type-*`) in `packages/ui/src/styles/globals.css` & `/design-system`
- [x] `/signup` (`apps/web/app/(auth)/signup/page.tsx`) with `SignupForm` + 6-digit OTP step
- [x] `/login` (`apps/web/app/(auth)/login/page.tsx`) with `LoginForm` + 2FA / unverified OTP step
      Files: `apps/web/features/auth/components/*`, `apps/web/app/(auth)/*`, `packages/ui/src/components/*`
      Notes: Built on shadcn `signup-05` structure with `@workspace/ui` buttons and semantic `.type-*` classes.
      Open: `/forgot-password`, `/reset-password`, and `/onboarding` UI pages not started.

## Onboarding UI [done]

- [x] `/onboarding` (`apps/web/app/(auth)/onboarding/page.tsx`) with session & `onboardingCompleted` guard
- [x] 2-step `OnboardingForm` (Step 1: Individual vs Organization; Step 2: Name, Role chips, Industry, conditional Org fields)
      Files: `apps/web/features/users/*`, `apps/web/app/(auth)/onboarding/page.tsx`
      Notes: Uses `@workspace/shared` `onboardingSchema`, `@assistra/icons`, `Combobox`, and `motion` transitions.

## Forgot & Reset Password UI [done]

- [x] `/forgot-password` (`apps/web/app/(auth)/forgot-password/page.tsx`) with generic confirmation state
- [x] `/reset-password` (`apps/web/app/(auth)/reset-password/page.tsx`) with `?token=` guard & `<Suspense>`
      Files: `apps/web/features/auth/components/forgot-password-form.tsx`, `apps/web/features/auth/components/reset-password-form.tsx`
      Notes: Uses `forgotPasswordSchema`, `resetPasswordSchema` + `confirmPassword`, `@assistra/icons`, and `motion`.

## Navigation [done]

- [x] Data-only navigation tree (`POPOVER_NAVIGATION`, `SIDEBAR_NAVIGATION`, `NAVIGATION_TREE`), `ALL_NAV_KEYS`, and `getVisibleNavTree` in `@workspace/shared`
      Files: `packages/shared/src/navigation/navigation.config.ts`, `packages/shared/src/navigation/index.ts`, `apps/api/src/navigation.test.ts`
      Notes: Pure TS with no Prisma/Node/route/icon imports; `requiresAccountType: "ORGANIZATION"` on `popover.workspaces`; non-toggleable `popover` & `support`.
      Open: Sidebar UI, app shell, `/goals` static page, settings UI, and nav preference API/DB persistence not started.

## App Shell & Sidebar [done]

- [x] `AppSidebar`, `AppShell`, and `NAV_META` route/icon registry in `apps/web/features/navigation/*`
- [x] `(app)` layout (`apps/web/app/(app)/layout.tsx`), static `/goals` page, and post-onboarding/login redirect to `/goals`
      Files: `apps/web/features/navigation/*`, `apps/web/app/(app)/*`, `packages/ui/src/components/{popover,avatar,collapsible,tooltip,sheet}.tsx`
      Notes: 268px collapsible sidebar with 20px padding, accordion groups, `#EAF1F2` active state with yellow-accented primary icons, and bottom user profile `Popover` with Logout.
      Open: Remaining sidebar routes, settings UI, and nav preference API/DB persistence not started.

## Sidebar Workspace Switcher [done]

- [x] Added workspace switcher list (initials badge, name, `memberCount`, active ring + `TickCircleIcon`) at the top of the user `Popover` in `AppSidebar`
- [x] Added `fetchWorkspaces` / `switchWorkspace` (`POST /api/workspaces/:workspaceId/switch`) and `activeWorkspaceId` on `GET /api/users/me`
      Files: `apps/web/features/navigation/components/app-sidebar.tsx`, `apps/web/features/workspaces/{api,hooks}.ts`, `apps/web/features/auth/api.ts`, `packages/ui/src/components/skeleton.tsx`
      Notes: Uses `Skeleton` for loading state and `max-h-56 overflow-y-auto` cap above navigation links and Logout.
      Open: None.

## Workspaces & Invitations Pages [done]

- [x] Added `/workspaces` (`WorkspacesList` with inline title edit & `AlertDialog` delete, `CreateWorkspaceDialog` gated by `canCreateWorkspace`)
- [x] Added `/workspaces/invitations` (`InvitationsList` with `Workspace`, `Invited By`, `Role`, `Status`, and `AlertDialog`-confirmed Accept/Reject actions)
      Files: `apps/web/app/(app)/workspaces/page.tsx`, `apps/web/app/(app)/workspaces/invitations/page.tsx`, `apps/web/features/workspaces/*`, `packages/ui/src/components/{table,dialog,alert-dialog}.tsx`
      Notes: Uses `.type-*` typography, `@assistra/icons`, `shadcn` Base UI primitives, and `WorkspacesSubnav`.
      Open: Separate Invite Users page not started.

## Reusable Data Table [done]

- [x] Installed `@tanstack/react-table@^8` in `apps/web` and created `components/data-table/` (`DataTable`, `DataTableToolbar`, `DataTableColumnHeader`, `DataTablePagination`)
- [x] Added Outbound SMS showcase on `/design-system` (`components/design-system/data-table-showcase.tsx`)
      Files: `apps/web/components/data-table/*`, `apps/web/components/design-system/data-table-showcase.tsx`, `apps/web/app/design-system/page.tsx`
      Notes: Supports client-side & manual server-side sorting/filtering/pagination, row selection + bulk actions, tinted header, and `StatusBadge`.
      Open: None.

## Warehouses [done]

- [x] Added `/warehouse` screen (`DataTable`, `StatusBadge`, `DropdownMenu` actions, `?page=` URL sync, loading/empty/error-retry states)
- [x] Added `WarehouseFormDialog` (shared create/edit `react-hook-form` + `@workspace/shared` schemas, dirty close guard, `409` field mapping), `WarehouseViewDialog`, and `WarehouseDeleteDialog` (`AlertDialog`, `404` -> already deleted)
- [x] Mounted `Toaster` in `app/layout.tsx` and added `ApiError.details` in `lib/axios.ts`
      Files: `apps/web/app/(app)/warehouse/page.tsx`, `apps/web/features/warehouses/*`, `apps/web/lib/axios.ts`, `apps/web/app/layout.tsx`
      Notes: Reusable patterns for Products/Margin/Inventory: `features/<feature>/{api,hooks,errors,labels}.ts`, typed error mapping, `DataTable` manual pagination + `?page=`, shared form dialog.
      Open: Automated web tests not configured (manual checklist used).

## Products list [done]

- [x] Added `/products` list screen (`ProductsScreen`, `ProductsTable`, `ProductFilterPopover`, `ProductDeleteDialog`, `ProductsEmptyState`) and `/products/:id/view` right-side `ProductViewDrawer` via shared `app/(app)/products/layout.tsx`
- [x] Added shared `useDebouncedValue` in `apps/web/lib/`, catalog lookup API/hooks in `apps/web/features/catalog/`, `aria-sort` + 3rd-click sort clear in `DataTable`, and `apps/api/src/scripts/seed-products-dev.ts`
      Files: `apps/web/app/(app)/products/*`, `apps/web/features/products/*`, `apps/web/features/catalog/*`, `apps/web/lib/use-debounced-value.ts`, `apps/web/components/data-table/*`
      Notes: Reused `DataTable`, `PageHeader`, `http`/`toApiError`, `AlertDialog`, `Sheet`, `Combobox`, `Popover`, and `Toast`. URL query string stores status, brandId, sku, fulfillment, sort, and page.
      Open: Placeholders for stock status counts/tab filtering (`TODO(PHASE-5)`), neutral product image placeholder (uploads out of scope), and disabled "Create Product" button (`3b-2`).

## Product wizard [done]

- [x] Split `/products` into `(list)` route group (keeps list behind `/products/:id/view` drawer) and added `/products/new` & `/products/:id/edit` (`ProductWizard`, all 5 steps active in order `1..5`)
- [x] Added `Stepper` (`packages/ui`), `LookupSelect` (inline add + `409` select-existing), `MoneyInput`, `ImageUpload`, `LazyRichTextEditor` (`@tiptap/react` v3, client-only), `ContentMediaStep` (with zero-dependency CSV keyword import), `FaqsStep`, `form-mapping.ts`, and `ProductDetails`
- [x] Wired Create Product CTA, row Edit menu, drawer Edit button, saved-variant removal confirm, unsaved-changes guard, and browser-side `DOMPurify` re-sanitization in `ProductDetails`
      Files: `packages/ui/src/components/stepper.tsx`, `apps/web/app/(app)/products/*`, `apps/web/features/catalog/components/lookup-select.tsx`, `apps/web/features/products/*`
      Notes: Reusable patterns: `LookupSelect` (filters out reserved `"Unassigned"` and blocks adding it), `MoneyInput`, `ImageUpload`, `RichTextEditor`, `Stepper`, and `ProductDetails`.
      Open: Edit is last-write-wins (full `variants`, `faqs`, and `content` sent on save); browser Back is an accepted exception on unsaved-changes guard; AI generation for content/FAQs/keywords is out of scope.

## Reports foundations (R0) [done]

- [x] Added `FBM` label and badge tone to product labels and table, and removed channel-change fulfillment clearing/notice from `BasicInformationStep`
- [x] Updated `ProductDetails` drawer to display `"—"` when `product.upc` is `null` and `productDetailToFormValues` to pre-fill `""` (wizard still requires a valid 12–14 digit UPC on save)
      Files: `apps/web/features/products/{labels,form-mapping}.ts`, `apps/web/features/products/components/{products-table,product-details}.tsx`, `apps/web/features/products/components/wizard/basic-information-step.tsx`
      Open: Report screens come in later tasks.

## Reports list [done]

- [x] Added `/reports` screen (`ReportsScreen`, `ReportsTable`, `ReportFilterPopover`, `ReportsEmptyState`) with URL query state, debounced search, Luxon browser-timezone presets (`Last 7/30 days`), native date inputs (`YYYY-MM-DD` as-is), and `"—"` metric placeholders
- [x] Added sticky left (`Report Name`) and sticky right (`Actions`) support via `DataTableColumnMeta.sticky` in `DataTable` (opaque light/dark surfaces, Warehouse/Products unchanged) and installed `luxon@3.7.2` + `@types/luxon@3.7.6`
      Files: `apps/web/app/(app)/reports/page.tsx`, `apps/web/features/reports/*`, `apps/web/components/data-table/{data-table,index}.ts`
      Notes: Disabled Create Report and Delete buttons use `aria-disabled="true"` + `"Coming soon"` tooltip for keyboard accessibility.
      Open: Report creation wizard, view/delete/export actions, and live totals come in later tasks.

## Report import wizard [done]

- [x] Added `/reports/new` (`ReportWizardShell`, `ReportCreateForm`, `ReportUploadDialog`) and `/reports/[reportId]/import/[importId]` (`ReportImportSession`, `MissingSkuModal`) with `Stepper` `variant="reports"`, `Progress`, `Alert`, and static sample CSV
- [x] Added `packages/shared` pure helpers (`suggestImportMapping`, `parseCsvPreview`, `detectCsvProblems`, `REPORT_IMPORT_ERROR_CODES`, `REPORT_FINALIZE_PHASES`), XHR raw-`File` upload with `AbortSignal`, 1s status polling with backoff `"Reconnecting..."`, and `MissingSkuModal` batch saving
      Files: `packages/shared/src/reports/*`, `packages/ui/src/components/{progress,alert,stepper}.tsx`, `apps/web/features/reports/*`, `apps/web/app/(app)/reports/{new,[reportId]/import/[importId]}/page.tsx`, `apps/web/public/samples/report-import-sample.csv`
      Notes: `Create Report` on `/reports` now links to `/reports/new`; report is created only on `Upload Now` and reused on retry.
      Open: Wizard steps 2–5 (`Review Orders`, `Verify Costs`, `Fixed Costs`, `Reports`) remain marked `"Coming soon"`.

## Review Orders (R3) [done]

- [x] Added `/reports/[reportId]` (`ReportReviewScreen`, `ReportOrdersTable`, `ReportOrdersFilterPopover`) with report redirect routing, 8 summary KPIs, debounced search, `statusKey` multi-select + date range filters, 25/50/100 URL pagination, and `COGS missing` / `Total Cost` columns
- [x] Added `listReportOrders`, `getReportOrdersSummary`, `deleteReportOrderLine` (with confirmation dialog on `DRAFT` reports, hidden on `DONE`), clickable rows / links on `/reports`, and `"Review orders"` CTA on the `Import complete` panel
      Files: `apps/web/app/(app)/reports/[reportId]/page.tsx`, `apps/web/features/reports/{api,hooks,labels,errors,format}.ts`, `apps/web/features/reports/components/*`
      Notes: `ReportWizardShell` defaults unchanged; Step 2 uses `max-w-7xl`. `"Next"` button stays disabled with `"Coming soon"` tooltip.
      Open: Verify Costs (Step 3), Fixed Costs (Step 4), and Done/Export come in later tasks.

## Verify Costs (R4) [done]

- [x] Added `/reports/[reportId]/costs` (Step 3) with `ReportCostsScreen`, `ReportCostsTable` (sticky Product/Status, KPIs, warning banner, `Missing costs only` switch), `ReportCostCellInput` (`parseCostInput`, Enter/Blur save, Escape revert), and enabled Step 2 `Next` link
- [x] Added `listReportCosts`, `getReportCostsSummary`, `patchReportCost` (updates cached list rows in place, invalidates summary/orders/detail), screen-level per-row save queue (`Error - Retry` on failure, `beforeunload` + link-navigation guard, `aria-live` status)
      Files: `packages/shared/src/reports/{reports.cost-queue,reports.test}.ts`, `packages/ui/src/components/stepper.tsx`, `apps/web/app/(app)/reports/[reportId]/costs/page.tsx`, `apps/web/features/reports/{api,hooks,labels,errors}.ts`, `apps/web/features/reports/components/*`
      Notes: `Next` stays disabled (`Coming soon`) in R4; in R5 its label will be `"Continue"` and it must wait for pending saves.

## Fixed Costs, Save, View & Delete (R5) [done]

- [x] Added `/reports/[reportId]/fixed-costs` (`ReportFixedCostsScreen`) with 8 KPI cards, reused `ReportOrdersTable`, **Add Fixed Costs** split modal (`ReportSummaryModal` in `"edit"` mode), and **Save report** confirmation/redirect (`409` refresh, scoped `useIsMutating`)
- [x] Enabled Step 3 **Continue** (disabled `"Saving..."` while pending), `"N changes failed to save"` + **Retry all** banner, `getReportEntryHref` helper, and `/reports` list `DONE` totals, **Edit**/**View**/**Delete** actions, and read-only View modal
      Files: `apps/web/app/(app)/reports/[reportId]/fixed-costs/page.tsx`, `apps/web/features/reports/{api,hooks,labels,errors,navigation,cost-queue-store}.ts`, `apps/web/features/reports/components/*`

## Reports R6 (Exports) [done]

- [x] Added `ReportExportDropdown` (`Export as PDF` / `Export as CSV`) to `ReportsTable` (before `Status` column) and `ReportSummaryModal` view-mode footer
- [x] Uses `POST .../export/:format/ticket` (`requestReportExportTicket`) then navigates to the single-use download URL so large CSVs stream directly to disk; `DRAFT` rows stay keyboard-focusable (`aria-disabled="true"`) with `"Save the report to export it"` tooltip
- [x] Added spinner, `"Preparing your download"` / `"Download started"` toasts, double-click lock per report, `aria-live="polite"` announcements, and safe error mapping (`toReportExportError`)
      Files: `apps/web/features/reports/{api,errors}.ts`, `apps/web/features/reports/components/{report-export-dropdown,reports-table,reports-screen,report-summary-modal}.tsx`

## Margin [done]

- [x] Added `/margin` screen (`MarginScreen`, `MarginTable` with inline auto-saving cost cells, `MarginFilterPopover`, bulk edit/delete dialogs, export menu) with URL query state and empty/error states
- [x] Moved `parseCostInput` / `formatCostCentsForInput` to `ecommerce.money.ts` and added `applyMarginCosts` for local row recalculation after each save
- [x] Merged product/variant/SKU into one sticky-left column (checkbox at `left-0`, product at `left-8`), moved Brand to third, and right-aligned money cells under their headers
      Files: `apps/web/app/(app)/margin/page.tsx`, `apps/web/features/margin/*`, `packages/shared/src/margin/*`, `packages/shared/src/ecommerce/ecommerce.money.ts`
      Notes: Inline saves merge only the changed field into the cached page, so late responses cannot overwrite other edits.
      Open: CSV import (shown as "Coming soon").

## Inventory [done]

- [x] Added `/inventory` screen (`InventoryScreen`, `InventoryTable` with one dynamic column per warehouse, inline auto-saving stock cells, inline fulfillment select, filter popover, bulk edit/delete dialogs, CSV export) with URL query state and empty/error states
- [x] Bulk edit sets fulfillment and/or stock per warehouse for the selected variants; stock saves merge only the changed warehouse into the cached page
- [x] Merged product, variant and SKU into one sticky-left identity column (same as Margin) so identity stays pinned while scrolling warehouse columns
      Files: `apps/web/app/(app)/inventory/page.tsx`, `apps/web/features/inventory/*`
      Notes: Reuses the Warehouses/Margin pattern (`features/<feature>/{api,hooks,errors,labels}.ts`) plus `stock-input.ts`.
      Open: None.

## Purchase Orders setup CTA [done]

- [x] Removed the header setup and redundant banner CTAs until PO & Invoice Settings exist
- [x] Kept the Configure/Set up action only in the purchase orders empty state before setup
- [x] Changed the post-setup header action to `Edit PO Settings`
- [x] Hid the header Create action while the empty state is shown to avoid duplicate create CTAs
      Files: `apps/web/features/purchase-orders/components/purchase-orders-screen.tsx`

## Reports live UX & performance [done]

- [x] Split Step 1 progress bar (`ReportImportSession`) into `Sending file` (XHR percent) and `Checking rows` (indeterminate until first server update, then server `processedBytes`/`totalBytes` + `Rows checked`), polling every `1500 ms` with exponential backoff (`hooks.ts`); surfaced `WORKSPACE_BUSY` / lock-wait messaging and direct **Retry import** (`POST .../finalize`) on failed finalize when staged rows exist
- [x] Added instant optimistic cost/KPI cache updates (`cost-queue-store.ts`, `report-costs-table.tsx`, `usePatchReportCostMutation`) with 450 ms input debounce and a single `costsSummary` reconcile refetch 2 s after queue idle (`ReportCostsScreen`)
- [x] Updated `fixedExpenses` and `summary` caches immediately via `calculateReportTotals` on add/update/delete, and pinned `ReportWizardShell` bottom sticky bar (`min-h-full` + `flex-1` + `mt-auto`) across screen sizes and initial loading states
      Files: `apps/web/features/reports/{api,cost-queue-store,hooks,labels}.ts`, `apps/web/features/reports/components/{report-import-session,report-costs-table,report-costs-screen,report-fixed-costs-screen,report-review-screen,report-wizard-shell}.tsx`
