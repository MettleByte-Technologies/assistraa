import { describe, expect, it } from "vitest";
import { MAX_STOCK_QUANTITY } from "../ecommerce/ecommerce.schema";
import {
	applyInventoryStock,
	sumStock,
	zeroFilledStockMap,
} from "./inventory.row";
import {
	bulkDeleteInventorySchema,
	bulkUpdateInventorySchema,
	type InventoryRowDto,
	inventoryListQuerySchema,
	inventoryVariantIdParamSchema,
	MAX_INVENTORY_BULK_IDS,
	MAX_INVENTORY_WAREHOUSES,
	updateInventorySchema,
} from "./inventory.schema";

const UUID_A = "123e4567-e89b-42d3-a456-426614174000";
const UUID_B = "123e4567-e89b-42d3-a456-426614174001";

function uuidFor(n: number): string {
	return `123e4567-e89b-42d3-a456-${n.toString(16).padStart(12, "0")}`;
}

function makeRow(overrides: Partial<InventoryRowDto> = {}): InventoryRowDto {
	return {
		variantId: "v-1",
		brandName: "Acme",
		sku: "SKU-1",
		asin: "B0ABC",
		productName: "Running Shoe",
		variantName: "Blue / 9",
		variantTypeName: "Size",
		fulfillment: "FBA",
		salesPrice: 2500,
		stocks: { [UUID_A]: 4, [UUID_B]: 0 },
		totalStock: 4,
		value: 10_000,
		...overrides,
	};
}

describe("inventoryListQuerySchema", () => {
	it("applies pagination and sort defaults", () => {
		expect(inventoryListQuerySchema.parse({})).toEqual({
			page: 1,
			pageSize: 20,
			sortBy: "sku",
			sortOrder: "asc",
		});
	});

	it("parses filters", () => {
		expect(
			inventoryListQuerySchema.parse({
				brandId: UUID_A,
				asin: " B0ABC ",
				productName: "Shoe",
				sku: "SKU-1",
				page: "2",
				pageSize: "50",
				sortBy: "sellingPrice",
				sortOrder: "desc",
			}),
		).toEqual({
			brandId: UUID_A,
			asin: "B0ABC",
			productName: "Shoe",
			sku: "SKU-1",
			page: 2,
			pageSize: 50,
			sortBy: "sellingPrice",
			sortOrder: "desc",
		});
	});

	it("treats empty strings as omitted", () => {
		expect(
			inventoryListQuerySchema.parse({
				brandId: "",
				asin: "",
				productName: "",
				sku: "",
				sortBy: "",
				sortOrder: "",
			}),
		).toEqual({
			page: 1,
			pageSize: 20,
			sortBy: "sku",
			sortOrder: "asc",
		});
	});

	it("rejects invalid values", () => {
		expect(inventoryListQuerySchema.safeParse({ brandId: "nope" }).success).toBe(
			false,
		);
		expect(inventoryListQuerySchema.safeParse({ pageSize: "101" }).success).toBe(
			false,
		);
		expect(
			inventoryListQuerySchema.safeParse({ sortBy: "brandName" }).success,
		).toBe(false);
	});
});

describe("updateInventorySchema", () => {
	it("accepts fulfillment only or stocks only", () => {
		expect(updateInventorySchema.parse({ fulfillment: "WFS" })).toEqual({
			fulfillment: "WFS",
		});
		expect(
			updateInventorySchema.parse({
				stocks: [{ warehouseId: UUID_A, quantity: 7 }],
			}),
		).toEqual({ stocks: [{ warehouseId: UUID_A, quantity: 7 }] });
	});

	it("rejects an empty edit and an empty stocks array", () => {
		expect(updateInventorySchema.safeParse({}).success).toBe(false);
		expect(updateInventorySchema.safeParse({ stocks: [] }).success).toBe(false);
	});

	it("rejects duplicate warehouses", () => {
		const parsed = updateInventorySchema.safeParse({
			stocks: [
				{ warehouseId: UUID_A, quantity: 1 },
				{ warehouseId: UUID_A, quantity: 2 },
			],
		});
		expect(parsed.success).toBe(false);
	});

	it("enforces quantity bounds", () => {
		const entry = (quantity: number) => ({
			stocks: [{ warehouseId: UUID_A, quantity }],
		});
		expect(
			updateInventorySchema.safeParse(entry(MAX_STOCK_QUANTITY)).success,
		).toBe(true);
		expect(
			updateInventorySchema.safeParse(entry(MAX_STOCK_QUANTITY + 1)).success,
		).toBe(false);
		expect(updateInventorySchema.safeParse(entry(-1)).success).toBe(false);
		expect(updateInventorySchema.safeParse(entry(1.5)).success).toBe(false);
	});

	it("caps the number of warehouse entries", () => {
		const entries = Array.from(
			{ length: MAX_INVENTORY_WAREHOUSES + 1 },
			(_, i) => ({ warehouseId: uuidFor(i), quantity: 1 }),
		);
		expect(
			updateInventorySchema.safeParse({ stocks: entries }).success,
		).toBe(false);
		expect(
			updateInventorySchema.safeParse({ stocks: entries.slice(0, -1) })
				.success,
		).toBe(true);
	});

	it("strips unknown fields", () => {
		expect(
			updateInventorySchema.parse({ fulfillment: "FBA", unknown: true }),
		).toEqual({ fulfillment: "FBA" });
	});
});

describe("inventory bulk and param schemas", () => {
	it("dedupes ids and requires at least one edit field", () => {
		expect(
			bulkUpdateInventorySchema.parse({
				ids: [UUID_A, UUID_A],
				fulfillment: "FBA",
			}).ids,
		).toEqual([UUID_A]);
		expect(bulkUpdateInventorySchema.safeParse({ ids: [UUID_A] }).success).toBe(
			false,
		);
		expect(
			bulkUpdateInventorySchema.safeParse({ ids: [], fulfillment: "FBA" })
				.success,
		).toBe(false);
	});

	it("caps ids at MAX_INVENTORY_BULK_IDS", () => {
		const ids = Array.from({ length: MAX_INVENTORY_BULK_IDS }, (_, i) =>
			uuidFor(i),
		);
		expect(bulkDeleteInventorySchema.safeParse({ ids }).success).toBe(true);
		expect(
			bulkDeleteInventorySchema.safeParse({
				ids: [...ids, uuidFor(MAX_INVENTORY_BULK_IDS)],
			}).success,
		).toBe(false);
	});

	it("validates the variant id param", () => {
		expect(inventoryVariantIdParamSchema.parse({ variantId: UUID_A })).toEqual({
			variantId: UUID_A,
		});
		expect(
			inventoryVariantIdParamSchema.safeParse({ variantId: "nope" }).success,
		).toBe(false);
	});
});

describe("zeroFilledStockMap", () => {
	it("includes every warehouse, defaulting missing rows to zero", () => {
		expect(
			zeroFilledStockMap(
				[UUID_A, UUID_B],
				[{ warehouseId: UUID_A, quantity: 3 }],
			),
		).toEqual({ [UUID_A]: 3, [UUID_B]: 0 });
	});
});

describe("sumStock", () => {
	it("sums all warehouse quantities", () => {
		expect(sumStock({ [UUID_A]: 4, [UUID_B]: 6 })).toBe(10);
		expect(sumStock({})).toBe(0);
	});
});

describe("applyInventoryStock", () => {
	it("changes only the provided warehouse and recomputes totals", () => {
		const row = makeRow();
		const next = applyInventoryStock(row, {
			stocks: [{ warehouseId: UUID_B, quantity: 3 }],
		});

		expect(next.stocks).toEqual({ [UUID_A]: 4, [UUID_B]: 3 });
		expect(next.totalStock).toBe(7);
		expect(next.value).toBe(17_500);
	});

	it("updates fulfillment without changing stock", () => {
		const row = makeRow();
		const next = applyInventoryStock(row, { fulfillment: "DROPSHIP" });

		expect(next.fulfillment).toBe("DROPSHIP");
		expect(next.stocks).toEqual(row.stocks);
		expect(next.totalStock).toBe(row.totalStock);
		expect(next.value).toBe(row.value);
	});

	it("does not mutate the source row", () => {
		const row = makeRow();
		const next = applyInventoryStock(row, {
			stocks: [{ warehouseId: UUID_A, quantity: 99 }],
		});

		expect(row.stocks[UUID_A]).toBe(4);
		expect(next.stocks[UUID_A]).toBe(99);
	});
});
