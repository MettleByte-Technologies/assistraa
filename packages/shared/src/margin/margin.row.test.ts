import { describe, expect, it } from "vitest";
import { applyMarginCosts } from "./margin.row";
import type { MarginRowDto } from "./margin.schema";

function makeRow(overrides: Partial<MarginRowDto> = {}): MarginRowDto {
	return {
		variantId: "v-1",
		brandName: "Acme",
		sku: "SKU-1",
		productName: "Running Shoe",
		variantName: "Blue / 9",
		fulfillment: "FBA",
		channel: "AMAZON",
		sellingPrice: 2000,
		shippingCharged: 500,
		mapPrice: 2500,
		cogs: 1000,
		prepAndLabel: 100,
		channelInbound: 200,
		shippingCost: 300,
		inboundWarehouse: 400,
		otherCosts: 50,
		salesPrice: 2500,
		sellerFee: 375,
		totalCosts: 2425,
		marginAmount: 75,
		marginPercent: 3.09,
		...overrides,
	};
}

describe("applyMarginCosts", () => {
	it("changes only the provided field and recomputes derived values", () => {
		const row = makeRow();
		const next = applyMarginCosts(row, { cogs: 500 });

		expect(next.cogs).toBe(500);
		expect(next.sellingPrice).toBe(row.sellingPrice);
		expect(next.sellerFee).toBe(375);
		expect(next.totalCosts).toBe(1925);
		expect(next.marginAmount).toBe(575);
		expect(next.marginPercent).toBe(29.87);
	});

	it("clears MAP without changing totals", () => {
		const row = makeRow();
		const next = applyMarginCosts(row, { mapPrice: null });

		expect(next.mapPrice).toBeNull();
		expect(next.totalCosts).toBe(row.totalCosts);
		expect(next.marginAmount).toBe(row.marginAmount);
	});

	it("uses the row channel for the seller fee", () => {
		const row = makeRow({ channel: "SHOPIFY" });
		const next = applyMarginCosts(row, { sellingPrice: 1000 });

		expect(next.salesPrice).toBe(1500);
		expect(next.sellerFee).toBe(60);
		expect(next.totalCosts).toBe(2110);
		expect(next.marginAmount).toBe(-610);
		expect(next.marginPercent).toBe(-28.91);
	});
});
