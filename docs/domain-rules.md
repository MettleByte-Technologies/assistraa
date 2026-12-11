# Domain Rules

## Ecommerce

### Sales Channels & Fees
- `SALES_CHANNELS`: `AMAZON` (15%), `SHOPIFY` (4%), `WALMART` (15%).
- Fee percents are defined in a single `CHANNEL_FEE_PERCENTS` mapping in `packages/shared`.

### Fulfillment Rules
- `FULFILLMENT_TYPES`: `DROPSHIP`, `FBA`, `WFS`.
- Compatibility: `FBA` is only allowed with `AMAZON`, `WFS` is only allowed with `WALMART`, and `DROPSHIP` is allowed with any channel.

### Stock Status
- `STOCK_STATUS_RANGES` (inclusive bounds, `null` max means no upper limit):
  - `OUT_OF_STOCK`: `0..0`
  - `LOW_STOCK`: `1..10`
  - `IN_STOCK`: `1..null`
- Statuses overlap intentionally (e.g. `5` units is both `LOW_STOCK` and `IN_STOCK`). "All products" means no filter.
- Status is always calculated from total stock across all variants and warehouses, never stored. Negative stock is invalid.

### Money & Margin Formulas
- Money is stored and computed as integer USD cents (never floats). `moneyCentsSchema` is capped at `100_000_000` cents; `stockQuantitySchema` is capped at `1_000_000`.
- `salesPrice = sellingPrice + shippingCharged`
- `sellerFee = round-half-up(salesPrice * feePercent / 100)`
- `totalCosts = cogs + prepAndLabel + channelInbound + shippingCost + inboundWarehouse + otherCosts + sellerFee`
- `marginAmount = salesPrice - totalCosts` (can be negative)
- `marginPercent = (marginAmount / totalCosts) * 100` rounded to 2 decimals (half away from zero via integer math), or `null` when `totalCosts === 0`.
- `MAP` price is stored but excluded from cost/margin calculations.
- `inventoryValue = salesPrice * totalStock` (per variant).

### Workspace Scoping, Soft Delete & Permissions
- All ecommerce data belongs to a workspace; routes are nested under `/api/workspaces/:workspaceId/<resource>` with no reliance on session `activeWorkspaceId`.
- Workspace access is resolved via `getAccessibleWorkspace(db, actor, workspaceId)` using `visibleWorkspacesWhere` (returns `404` when hidden or soft-deleted).
- Catalog data uses soft delete (`deletedAt`).
- Policy actions `catalog:read` and `catalog:write` are allowed for every role that can see the workspace (`SUPER_ADMIN`, `ADMIN`, `USER`, and workspace guests). Roles only restrict workspace/org/invite operations.

### Open Items for Later Phases
- SKU unique per workspace among non-deleted rows.
- Warehouse with stock cannot be deleted.
- Lookup deletion rules.
- Product/Variant Prisma schema and enums.

### Warehouses
- `s2Code` is required on create (1..50 chars, trimmed) and never empty on edit (meaning unknown, confirm with client).
- Active warehouse names are unique per workspace (case-insensitive via `nameKey`, ignoring soft-deleted rows).
- Inactive (`INACTIVE`) warehouses are still shown on Inventory (Phase 5); soft-deleted (`deletedAt` set) warehouses are excluded everywhere.
