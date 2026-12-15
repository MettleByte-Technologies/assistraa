import { CHANNEL_FEE_PERCENTS, type SalesChannel } from "./ecommerce.enums";

export interface VariantCostCalculationInput {
	channel: SalesChannel;
	sellingPrice: number;
	shippingCharged: number;
	cogs: number;
	prepAndLabel: number;
	channelInbound: number;
	shippingCost: number;
	inboundWarehouse: number;
	otherCosts: number;
}

export interface VariantCostCalculationResult {
	salesPrice: number;
	feePercent: number;
	sellerFee: number;
	totalCosts: number;
	marginAmount: number;
	marginPercent: number | null;
}

function assertNonNegativeInteger(value: number, name: string): void {
	if (!Number.isInteger(value) || value < 0) {
		throw new RangeError(`${name} must be a non-negative integer`);
	}
}

/**
 * Computes marginPercent = (marginAmount / totalCosts) * 100 rounded to 2 decimal
 * places (round half away from zero) using exact BigInt integer math.
 */
export function computeMarginPercent(
	marginAmount: number,
	totalCosts: number,
): number | null {
	if (totalCosts === 0) {
		return null;
	}
	if (marginAmount === 0) {
		return 0;
	}

	const absNumerator = BigInt(Math.abs(marginAmount)) * 10_000n;
	const denom = BigInt(totalCosts);
	let hundredths = absNumerator / denom;
	const remainder = absNumerator % denom;

	if (remainder * 2n >= denom) {
		hundredths += 1n;
	}

	const signed = marginAmount < 0 ? -hundredths : hundredths;
	return Number(signed) / 100;
}

/**
 * Calculates channel seller fee using round-half-up integer math.
 */
export function calculateSellerFee(
	salesPrice: number,
	channel: SalesChannel,
): number {
	assertNonNegativeInteger(salesPrice, "salesPrice");
	const feePercent = CHANNEL_FEE_PERCENTS[channel];
	return Number((BigInt(salesPrice) * BigInt(feePercent) + 50n) / 100n);
}

/**
 * Calculates variant sales price, channel seller fee (round-half-up),
 * total costs, margin amount, and margin percentage using integer cents.
 */
export function calculateVariantCosts(
	input: VariantCostCalculationInput,
): VariantCostCalculationResult {
	assertNonNegativeInteger(input.sellingPrice, "sellingPrice");
	assertNonNegativeInteger(input.shippingCharged, "shippingCharged");
	assertNonNegativeInteger(input.cogs, "cogs");
	assertNonNegativeInteger(input.prepAndLabel, "prepAndLabel");
	assertNonNegativeInteger(input.channelInbound, "channelInbound");
	assertNonNegativeInteger(input.shippingCost, "shippingCost");
	assertNonNegativeInteger(input.inboundWarehouse, "inboundWarehouse");
	assertNonNegativeInteger(input.otherCosts, "otherCosts");

	const salesPrice = input.sellingPrice + input.shippingCharged;
	const feePercent = CHANNEL_FEE_PERCENTS[input.channel];
	const sellerFee = calculateSellerFee(salesPrice, input.channel);

	const totalCosts =
		input.cogs +
		input.prepAndLabel +
		input.channelInbound +
		input.shippingCost +
		input.inboundWarehouse +
		input.otherCosts +
		sellerFee;

	const marginAmount = salesPrice - totalCosts;
	const marginPercent = computeMarginPercent(marginAmount, totalCosts);

	return {
		salesPrice,
		feePercent,
		sellerFee,
		totalCosts,
		marginAmount,
		marginPercent,
	};
}

/** Calculates variant inventory value in cents: salesPrice * totalStock. */
export function calculateInventoryValue(
	salesPriceCents: number,
	totalStock: number,
): number {
	assertNonNegativeInteger(salesPriceCents, "salesPriceCents");
	assertNonNegativeInteger(totalStock, "totalStock");
	return salesPriceCents * totalStock;
}
