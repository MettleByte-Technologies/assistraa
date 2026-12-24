import { describe, expect, it } from "vitest";
import {
	CHANNEL_FEE_PERCENTS,
	FULFILLMENT_TYPES,
	SALES_CHANNELS,
} from "./ecommerce.enums";
import {
	calculateInventoryValue,
	calculateVariantCosts,
} from "./ecommerce.margin";
import {
	formatCents,
	formatCostCentsForInput,
	formatCostInputOnBlur,
	formatLiveMoneyInput,
	parseCostInput,
	parseMoneyToCents,
} from "./ecommerce.money";
import {
	channelFulfillmentSchema,
	createLookupSchema,
	isFulfillmentAllowed,
	isReservedUnassignedLookupName,
	lookupListQuerySchema,
	lookupNameSchema,
	MAX_MONEY_CENTS,
	MAX_STOCK_QUANTITY,
	moneyCentsSchema,
	stockQuantitySchema,
} from "./ecommerce.schema";
import { getStockStatuses } from "./ecommerce.stock";

describe("channel and fulfillment rules", () => {
	it("allows every fulfillment type on every sales channel", () => {
		expect(FULFILLMENT_TYPES).toEqual(["DROPSHIP", "FBA", "FBM", "WFS"]);
		for (const channel of SALES_CHANNELS) {
			for (const fulfillment of FULFILLMENT_TYPES) {
				expect(isFulfillmentAllowed(channel, fulfillment)).toBe(true);
				expect(
					channelFulfillmentSchema.safeParse({ channel, fulfillment }).success,
				).toBe(true);
			}
		}
	});
});

describe("stock status", () => {
	it("handles boundary values and overlapping statuses", () => {
		expect(getStockStatuses(0)).toEqual(["OUT_OF_STOCK"]);
		expect(getStockStatuses(1)).toEqual(["LOW_STOCK"]);
		expect(getStockStatuses(5)).toEqual(["LOW_STOCK"]);
		expect(getStockStatuses(10)).toEqual(["LOW_STOCK"]);
		expect(getStockStatuses(11)).toEqual(["IN_STOCK"]);
	});

	it("rejects negative and non-integer stock", () => {
		expect(() => getStockStatuses(-1)).toThrow(RangeError);
		expect(() => getStockStatuses(1.5)).toThrow(RangeError);
	});
});

describe("schema boundaries", () => {
	it("enforces moneyCentsSchema bounds (0..100_000_000)", () => {
		expect(moneyCentsSchema.safeParse(0).success).toBe(true);
		expect(moneyCentsSchema.safeParse(MAX_MONEY_CENTS).success).toBe(true);
		expect(moneyCentsSchema.safeParse(-1).success).toBe(false);
		expect(moneyCentsSchema.safeParse(MAX_MONEY_CENTS + 1).success).toBe(false);
		expect(moneyCentsSchema.safeParse(12.5).success).toBe(false);
	});

	it("enforces stockQuantitySchema bounds (0..1_000_000)", () => {
		expect(stockQuantitySchema.safeParse(0).success).toBe(true);
		expect(stockQuantitySchema.safeParse(MAX_STOCK_QUANTITY).success).toBe(
			true,
		);
		expect(stockQuantitySchema.safeParse(-1).success).toBe(false);
		expect(stockQuantitySchema.safeParse(MAX_STOCK_QUANTITY + 1).success).toBe(
			false,
		);
		expect(stockQuantitySchema.safeParse(1.5).success).toBe(false);
	});
});

describe("money helpers", () => {
	it("parses valid money strings with trimming", () => {
		expect(parseMoneyToCents("12")).toBe(1200);
		expect(parseMoneyToCents("12.3")).toBe(1230);
		expect(parseMoneyToCents("12.34")).toBe(1234);
		expect(parseMoneyToCents("  0.05  ")).toBe(5);
		expect(parseMoneyToCents("0")).toBe(0);
	});

	it("rejects invalid money strings", () => {
		for (const invalid of [
			"12.345",
			"abc",
			"$12.34",
			"1,234.56",
			"+12.34",
			"1e2",
			"-12.34",
			"",
			"   ",
			".50",
			"12.",
		]) {
			expect(() => parseMoneyToCents(invalid)).toThrow();
		}
	});

	it("formats cents via Intl.NumberFormat", () => {
		expect(formatCents(0)).toBe("$0.00");
		expect(formatCents(1234)).toBe("$12.34");
		expect(formatCents(-500)).toBe("-$5.00");
	});

	it("formats and parses grouped money input strings", () => {
		expect(formatCostCentsForInput(0)).toBe("0.00");
		expect(formatCostCentsForInput(123450)).toBe("1,234.50");
		expect(formatCostCentsForInput(10000000)).toBe("100,000.00");
		expect(parseCostInput("1,234.50")).toBe(123450);
		expect(parseCostInput("1234")).toBe(123400);
		expect(formatCostInputOnBlur("1234")).toBe("1,234.00");
		expect(formatCostInputOnBlur("1,234.5")).toBe("1,234.50");
		expect(formatCostInputOnBlur("   ")).toBe("");
		expect(formatCostInputOnBlur("12,34")).toBeNull();
		expect(formatLiveMoneyInput("")).toBe("");
		expect(formatLiveMoneyInput("1200000")).toBe("1,200,000");
		expect(formatLiveMoneyInput("120,0000.10")).toBe("1,200,000.10");
		expect(formatLiveMoneyInput("12.")).toBe("12.");
		expect(formatLiveMoneyInput(".5")).toBe("0.5");
		expect(formatLiveMoneyInput("0012.345")).toBe("12.34");
	});
});

describe("margin and inventory value calculations", () => {
	const zeroCosts = {
		sellingPrice: 0,
		shippingCharged: 0,
		cogs: 0,
		prepAndLabel: 0,
		channelInbound: 0,
		shippingCost: 0,
		inboundWarehouse: 0,
		otherCosts: 0,
	};

	it("calculates seller fee for each channel", () => {
		expect(CHANNEL_FEE_PERCENTS).toEqual({
			AMAZON: 15,
			SHOPIFY: 4,
			WALMART: 15,
		});

		const amazon = calculateVariantCosts({
			...zeroCosts,
			channel: "AMAZON",
			sellingPrice: 2000,
			shippingCharged: 500,
			cogs: 1000,
		});
		expect(amazon.salesPrice).toBe(2500);
		expect(amazon.sellerFee).toBe(375);
		expect(amazon.totalCosts).toBe(1375);
		expect(amazon.marginAmount).toBe(1125);
		expect(amazon.marginPercent).toBe(81.82);

		const shopify = calculateVariantCosts({
			...zeroCosts,
			channel: "SHOPIFY",
			sellingPrice: 2000,
			shippingCharged: 500,
			cogs: 1000,
		});
		expect(shopify.sellerFee).toBe(100);
		expect(shopify.totalCosts).toBe(1100);
		expect(shopify.marginAmount).toBe(1400);
		expect(shopify.marginPercent).toBe(127.27);

		const walmart = calculateVariantCosts({
			...zeroCosts,
			channel: "WALMART",
			sellingPrice: 2000,
			shippingCharged: 500,
			cogs: 1000,
		});
		expect(walmart.sellerFee).toBe(375);
	});

	it("rounds seller fee half-up at exactly .5 cents", () => {
		// 10 * 15 / 100 = 1.5 -> 2
		const amazonHalf = calculateVariantCosts({
			...zeroCosts,
			channel: "AMAZON",
			sellingPrice: 10,
		});
		expect(amazonHalf.sellerFee).toBe(2);

		// 37.5 -> 38 (250 * 15 / 100)
		const walmartHalf = calculateVariantCosts({
			...zeroCosts,
			channel: "WALMART",
			sellingPrice: 250,
		});
		expect(walmartHalf.sellerFee).toBe(38);

		// 12.5 * 4 / 100 = 0.5 -> sellingPrice 12 -> 48/100 = 0.48 -> 0; sellingPrice 13 -> 52/100 = 0.52 -> 1
		// 25 * 4 / 100 = 1.00; 13 * 4 = 52; 38 * 4 = 152; 125 * 4 = 500; 12 -> 0.48; 13 -> 0.52
		// With sellingPrice 37.5 not integer, test shopify 4% at 12 (0.48 -> 0) and 13 (0.52 -> 1)
		expect(
			calculateVariantCosts({
				...zeroCosts,
				channel: "SHOPIFY",
				sellingPrice: 12,
			}).sellerFee,
		).toBe(0);
		expect(
			calculateVariantCosts({
				...zeroCosts,
				channel: "SHOPIFY",
				sellingPrice: 13,
			}).sellerFee,
		).toBe(1);
	});

	it("handles zero values and zero total costs", () => {
		const result = calculateVariantCosts({
			...zeroCosts,
			channel: "SHOPIFY",
		});
		expect(result).toEqual({
			salesPrice: 0,
			feePercent: 4,
			sellerFee: 0,
			totalCosts: 0,
			marginAmount: 0,
			marginPercent: null,
		});
	});

	it("handles negative margin and negative exact-half rounding away from zero", () => {
		// salesPrice = 1000, AMAZON fee = 150, cogs = 1850 -> totalCosts = 2000, marginAmount = -1000 -> -50%
		const neg = calculateVariantCosts({
			...zeroCosts,
			channel: "AMAZON",
			sellingPrice: 1000,
			cogs: 1850,
		});
		expect(neg.marginAmount).toBe(-1000);
		expect(neg.marginPercent).toBe(-50);

		// Exact-half negative case: marginAmount = -1, totalCosts = 20000 -> -0.005% -> -0.01%
		// salesPrice = 19999, SHOPIFY fee = roundHalfUp(19999*4/100) = 800, otherCosts = 19200 -> totalCosts = 20000
		// marginAmount = 19999 - 20000 = -1
		const negHalfSmall = calculateVariantCosts({
			...zeroCosts,
			channel: "SHOPIFY",
			sellingPrice: 19999,
			otherCosts: 19200,
		});
		expect(negHalfSmall.sellerFee).toBe(800);
		expect(negHalfSmall.totalCosts).toBe(20000);
		expect(negHalfSmall.marginAmount).toBe(-1);
		expect(negHalfSmall.marginPercent).toBe(-0.01);

		// Another negative exact-half case: marginAmount / totalCosts * 100 = -12.345% -> -12.35%
		// totalCosts = 200000, marginAmount = -24690 -> salesPrice = 175310
		// SHOPIFY fee on 175310 = roundHalfUp(7012.4) = 7012, cogs = 192988 -> totalCosts = 200000
		const negHalf = calculateVariantCosts({
			...zeroCosts,
			channel: "SHOPIFY",
			sellingPrice: 175310,
			cogs: 192988,
		});
		expect(negHalf.totalCosts).toBe(200000);
		expect(negHalf.marginAmount).toBe(-24690);
		expect(negHalf.marginPercent).toBe(-12.35);
	});

	it("handles large values accurately", () => {
		const large = calculateVariantCosts({
			...zeroCosts,
			channel: "AMAZON",
			sellingPrice: MAX_MONEY_CENTS,
			shippingCharged: MAX_MONEY_CENTS,
			cogs: 50_000_000,
			prepAndLabel: 1_000_000,
			channelInbound: 2_000_000,
			shippingCost: 3_000_000,
			inboundWarehouse: 4_000_000,
			otherCosts: 5_000_000,
		});
		expect(large.salesPrice).toBe(200_000_000);
		expect(large.sellerFee).toBe(30_000_000);
		expect(large.totalCosts).toBe(95_000_000);
		expect(large.marginAmount).toBe(105_000_000);
		expect(large.marginPercent).toBe(110.53);
	});

	it("calculates inventory value as salesPrice * totalStock", () => {
		expect(calculateInventoryValue(2500, 0)).toBe(0);
		expect(calculateInventoryValue(2500, 12)).toBe(30000);
		expect(calculateInventoryValue(MAX_MONEY_CENTS, MAX_STOCK_QUANTITY)).toBe(
			100_000_000_000_000,
		);
	});
});

describe("lookup schemas", () => {
	it("normalizes and validates lookup names", () => {
		expect(lookupNameSchema.parse("  Acme   Co\tLtd  ")).toBe("Acme Co Ltd");
		expect(createLookupSchema.parse({ name: "  Nike  " })).toEqual({
			name: "Nike",
		});
		expect(lookupNameSchema.safeParse("   ").success).toBe(false);
		expect(lookupNameSchema.safeParse("a".repeat(100)).success).toBe(true);
		expect(lookupNameSchema.safeParse("a".repeat(101)).success).toBe(false);
		expect(isReservedUnassignedLookupName("Unassigned")).toBe(true);
		expect(isReservedUnassignedLookupName("  unassigned  ")).toBe(true);
		expect(isReservedUnassignedLookupName("UNASSIGNED")).toBe(true);
		expect(isReservedUnassignedLookupName("Acme")).toBe(false);
		expect(createLookupSchema.safeParse({ name: "Unassigned" }).success).toBe(
			false,
		);
		expect(
			createLookupSchema.safeParse({ name: "  unassigned  " }).success,
		).toBe(false);
	});

	it("validates lookup list query with defaults and empty strings", () => {
		expect(lookupListQuerySchema.parse({})).toEqual({ limit: 50 });
		expect(lookupListQuerySchema.parse({ search: "", limit: "" })).toEqual({
			search: "",
			limit: 50,
		});
		expect(
			lookupListQuerySchema.parse({ search: "  ni ", limit: "20" }),
		).toEqual({
			search: "ni",
			limit: 20,
		});
		expect(lookupListQuerySchema.safeParse({ limit: "0" }).success).toBe(false);
		expect(lookupListQuerySchema.safeParse({ limit: "101" }).success).toBe(
			false,
		);
		expect(
			lookupListQuerySchema.safeParse({ search: "a".repeat(101) }).success,
		).toBe(false);
	});
});
