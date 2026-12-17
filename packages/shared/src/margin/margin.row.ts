import { calculateVariantCosts } from "../ecommerce/ecommerce.margin";
import type { MarginRowDto, UpdateMarginCostsInput } from "./margin.schema";

/**
 * Applies saved cost inputs to a row and recomputes its derived margin values
 * with the same pure function the API uses. Only provided fields change, so a
 * late save response can never overwrite a newer edit to another field.
 */
export function applyMarginCosts(
	row: MarginRowDto,
	input: UpdateMarginCostsInput,
): MarginRowDto {
	const next: MarginRowDto = {
		...row,
		...(input.sellingPrice !== undefined
			? { sellingPrice: input.sellingPrice }
			: {}),
		...(input.shippingCharged !== undefined
			? { shippingCharged: input.shippingCharged }
			: {}),
		...(input.mapPrice !== undefined ? { mapPrice: input.mapPrice } : {}),
		...(input.cogs !== undefined ? { cogs: input.cogs } : {}),
		...(input.prepAndLabel !== undefined
			? { prepAndLabel: input.prepAndLabel }
			: {}),
		...(input.channelInbound !== undefined
			? { channelInbound: input.channelInbound }
			: {}),
		...(input.shippingCost !== undefined
			? { shippingCost: input.shippingCost }
			: {}),
		...(input.inboundWarehouse !== undefined
			? { inboundWarehouse: input.inboundWarehouse }
			: {}),
		...(input.otherCosts !== undefined ? { otherCosts: input.otherCosts } : {}),
	};

	const calculated = calculateVariantCosts({
		channel: next.channel,
		sellingPrice: next.sellingPrice,
		shippingCharged: next.shippingCharged,
		cogs: next.cogs,
		prepAndLabel: next.prepAndLabel,
		channelInbound: next.channelInbound,
		shippingCost: next.shippingCost,
		inboundWarehouse: next.inboundWarehouse,
		otherCosts: next.otherCosts,
	});

	return {
		...next,
		salesPrice: calculated.salesPrice,
		sellerFee: calculated.sellerFee,
		totalCosts: calculated.totalCosts,
		marginAmount: calculated.marginAmount,
		marginPercent: calculated.marginPercent,
	};
}
