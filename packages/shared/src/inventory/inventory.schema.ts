import { z } from "zod";
import { paginationQuerySchema } from "../api/pagination";
import type { Paginated } from "../api/pagination";
import {
	type FulfillmentType,
	fulfillmentTypeSchema,
} from "../ecommerce/ecommerce.enums";
import { stockQuantitySchema } from "../ecommerce/ecommerce.schema";

export const MAX_INVENTORY_BULK_IDS = 100;
export const MAX_INVENTORY_WAREHOUSES = 100;

function emptyStringToUndefined(val: unknown): unknown {
	if (typeof val === "string") {
		const trimmed = val.trim();
		return trimmed.length === 0 ? undefined : trimmed;
	}
	return val;
}

export const INVENTORY_SORT_FIELDS = [
	"sku",
	"productName",
	"sellingPrice",
	"updatedAt",
] as const;
export const inventorySortFieldSchema = z.enum(INVENTORY_SORT_FIELDS);
export type InventorySortField = z.infer<typeof inventorySortFieldSchema>;

export const INVENTORY_SORT_ORDERS = ["asc", "desc"] as const;
export const inventorySortOrderSchema = z.enum(INVENTORY_SORT_ORDERS);
export type InventorySortOrder = z.infer<typeof inventorySortOrderSchema>;

export const inventoryFilterQuerySchema = z.object({
	brandId: z.preprocess(emptyStringToUndefined, z.uuid().optional()),
	asin: z.preprocess(emptyStringToUndefined, z.string().max(20).optional()),
	productName: z.preprocess(
		emptyStringToUndefined,
		z.string().max(200).optional(),
	),
	sku: z.preprocess(emptyStringToUndefined, z.string().max(64).optional()),
	sortBy: z.preprocess(
		emptyStringToUndefined,
		inventorySortFieldSchema.default("sku"),
	),
	sortOrder: z.preprocess(
		emptyStringToUndefined,
		inventorySortOrderSchema.default("asc"),
	),
});

export const inventoryListQuerySchema = inventoryFilterQuerySchema.extend(
	paginationQuerySchema.shape,
);

export type InventoryFilterQuery = z.infer<typeof inventoryFilterQuerySchema>;
export type InventoryListQuery = z.infer<typeof inventoryListQuerySchema>;

export const inventoryStockEntrySchema = z.object({
	warehouseId: z.uuid(),
	quantity: stockQuantitySchema,
});

export type InventoryStockEntry = z.infer<typeof inventoryStockEntrySchema>;

interface InventoryEdits {
	fulfillment?: FulfillmentType;
	stocks?: InventoryStockEntry[];
}

function refineInventoryEdits(data: InventoryEdits, ctx: z.RefinementCtx): void {
	if (
		data.fulfillment === undefined &&
		(data.stocks === undefined || data.stocks.length === 0)
	) {
		ctx.addIssue({
			code: "custom",
			message: "At least one field must be provided",
		});
	}

	const seenWarehouseIds = new Set<string>();
	for (const [index, entry] of (data.stocks ?? []).entries()) {
		if (seenWarehouseIds.has(entry.warehouseId)) {
			ctx.addIssue({
				code: "custom",
				path: ["stocks", index, "warehouseId"],
				message: "Duplicate warehouse",
			});
		}
		seenWarehouseIds.add(entry.warehouseId);
	}
}

const inventoryStocksFieldSchema = z
	.array(inventoryStockEntrySchema)
	.max(MAX_INVENTORY_WAREHOUSES)
	.optional();

export const updateInventorySchema = z
	.object({
		fulfillment: fulfillmentTypeSchema.optional(),
		stocks: inventoryStocksFieldSchema,
	})
	.superRefine(refineInventoryEdits);

export type UpdateInventoryInput = z.infer<typeof updateInventorySchema>;

const inventoryBulkIdsSchema = z
	.array(z.uuid())
	.min(1)
	.max(MAX_INVENTORY_BULK_IDS)
	.transform((ids) => [...new Set(ids)]);

export const bulkUpdateInventorySchema = z
	.object({
		ids: inventoryBulkIdsSchema,
		fulfillment: fulfillmentTypeSchema.optional(),
		stocks: inventoryStocksFieldSchema,
	})
	.superRefine(refineInventoryEdits);

export const bulkDeleteInventorySchema = z.object({
	ids: inventoryBulkIdsSchema,
});

export const inventoryVariantIdParamSchema = z.object({
	variantId: z.uuid(),
});

export type BulkUpdateInventoryInput = z.infer<
	typeof bulkUpdateInventorySchema
>;
export type BulkDeleteInventoryInput = z.infer<
	typeof bulkDeleteInventorySchema
>;
export type InventoryVariantIdParam = z.infer<
	typeof inventoryVariantIdParamSchema
>;

/** One column of the dynamic warehouse list rendered by the Inventory screen. */
export interface InventoryWarehouseDto {
	id: string;
	name: string;
}

/**
 * One table row: a variant with its product/brand identity, the saved quantity
 * per warehouse (zero-filled for every warehouse), total stock, and value.
 */
export interface InventoryRowDto {
	variantId: string;
	brandName: string;
	sku: string;
	asin: string | null;
	productName: string;
	variantName: string;
	variantTypeName: string;
	fulfillment: FulfillmentType;
	salesPrice: number;
	stocks: Record<string, number>;
	totalStock: number;
	value: number;
}

export type InventoryListResponse = Paginated<InventoryRowDto> & {
	warehouses: InventoryWarehouseDto[];
};
