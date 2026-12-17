import { describe, expect, it } from "vitest";
import { MAX_MONEY_CENTS } from "../ecommerce/ecommerce.schema";
import {
	bulkDeleteMarginSchema,
	bulkUpdateMarginSchema,
	MARGIN_EDITABLE_FIELD_LABELS,
	MARGIN_EDITABLE_FIELDS,
	MAX_MARGIN_BULK_IDS,
	marginListQuerySchema,
	marginVariantIdParamSchema,
	updateMarginCostsSchema,
} from "./margin.schema";

const UUID_A = "123e4567-e89b-42d3-a456-426614174000";
const UUID_B = "123e4567-e89b-42d3-a456-426614174001";

function uuidFor(n: number): string {
	return `123e4567-e89b-42d3-a456-${n.toString(16).padStart(12, "0")}`;
}

describe("margin editable field registry", () => {
	it("has a label for every editable field", () => {
		expect(Object.keys(MARGIN_EDITABLE_FIELD_LABELS).sort()).toEqual(
			[...MARGIN_EDITABLE_FIELDS].sort(),
		);
	});

	it("accepts every editable field in the update schema", () => {
		for (const field of MARGIN_EDITABLE_FIELDS) {
			const value = field === "mapPrice" ? null : 1234;
			const parsed = updateMarginCostsSchema.safeParse({ [field]: value });
			expect(parsed.success, field).toBe(true);
		}
	});
});

describe("updateMarginCostsSchema", () => {
	it("accepts a partial update and rejects an empty one", () => {
		expect(updateMarginCostsSchema.parse({ cogs: 500 })).toEqual({ cogs: 500 });
		expect(updateMarginCostsSchema.safeParse({}).success).toBe(false);
	});

	it("treats null MAP as clearing the value", () => {
		expect(updateMarginCostsSchema.parse({ mapPrice: null })).toEqual({
			mapPrice: null,
		});
	});

	it("enforces money bounds", () => {
		expect(
			updateMarginCostsSchema.safeParse({ cogs: MAX_MONEY_CENTS }).success,
		).toBe(true);
		expect(
			updateMarginCostsSchema.safeParse({ cogs: MAX_MONEY_CENTS + 1 }).success,
		).toBe(false);
		expect(updateMarginCostsSchema.safeParse({ cogs: -1 }).success).toBe(false);
		expect(updateMarginCostsSchema.safeParse({ cogs: 12.5 }).success).toBe(
			false,
		);
	});

	it("strips unknown fields", () => {
		expect(updateMarginCostsSchema.parse({ cogs: 1, unknown: true })).toEqual({
			cogs: 1,
		});
	});
});

describe("marginListQuerySchema", () => {
	it("applies pagination and sort defaults", () => {
		expect(marginListQuerySchema.parse({})).toEqual({
			page: 1,
			pageSize: 20,
			sortBy: "sku",
			sortOrder: "asc",
		});
	});

	it("parses filters and coerces COGS cents", () => {
		expect(
			marginListQuerySchema.parse({
				brandId: UUID_A,
				asin: " B0ABC ",
				productName: "Shoe",
				sku: "SKU-1",
				cogs: "1200",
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
			cogs: 1200,
			page: 2,
			pageSize: 50,
			sortBy: "sellingPrice",
			sortOrder: "desc",
		});
	});

	it("treats empty strings as omitted", () => {
		expect(
			marginListQuerySchema.parse({
				brandId: "",
				asin: "",
				productName: "",
				sku: "",
				cogs: "",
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
		expect(marginListQuerySchema.safeParse({ brandId: "nope" }).success).toBe(
			false,
		);
		expect(marginListQuerySchema.safeParse({ cogs: "12.5" }).success).toBe(
			false,
		);
		expect(marginListQuerySchema.safeParse({ pageSize: "101" }).success).toBe(
			false,
		);
		expect(
			marginListQuerySchema.safeParse({ sortBy: "brandName" }).success,
		).toBe(false);
	});
});

describe("margin bulk and param schemas", () => {
	it("dedupes ids and requires at least one edit field", () => {
		expect(
			bulkUpdateMarginSchema.parse({ ids: [UUID_A, UUID_A], sellingPrice: 100 })
				.ids,
		).toEqual([UUID_A]);
		expect(bulkUpdateMarginSchema.safeParse({ ids: [UUID_A] }).success).toBe(
			false,
		);
		expect(
			bulkUpdateMarginSchema.safeParse({ ids: [], brandId: UUID_B }).success,
		).toBe(false);
		expect(
			bulkUpdateMarginSchema.safeParse({ ids: [UUID_A], brandId: "nope" })
				.success,
		).toBe(false);
	});

	it("caps ids at MAX_MARGIN_BULK_IDS", () => {
		const ids = Array.from({ length: MAX_MARGIN_BULK_IDS }, (_, i) =>
			uuidFor(i),
		);
		expect(bulkDeleteMarginSchema.safeParse({ ids }).success).toBe(true);
		expect(
			bulkDeleteMarginSchema.safeParse({
				ids: [...ids, uuidFor(MAX_MARGIN_BULK_IDS)],
			}).success,
		).toBe(false);
	});

	it("validates the variant id param", () => {
		expect(marginVariantIdParamSchema.parse({ variantId: UUID_A })).toEqual({
			variantId: UUID_A,
		});
		expect(
			marginVariantIdParamSchema.safeParse({ variantId: "nope" }).success,
		).toBe(false);
	});
});
