import { z } from "zod";
import {
	type FulfillmentType,
	fulfillmentTypeSchema,
	type SalesChannel,
	salesChannelSchema,
} from "./ecommerce.enums";

/**
 * Checks whether a fulfillment type is permitted for the given sales channel.
 * Channel-specific restrictions are currently disabled; channel rules may return later.
 */
export function isFulfillmentAllowed(
	_channel: SalesChannel,
	_fulfillment: FulfillmentType,
): boolean {
	return true;
}

/** Zod superRefine helper enforcing channel/fulfillment compatibility on product schemas. */
export function refineChannelFulfillment(
	value: { channel: SalesChannel; fulfillment: FulfillmentType },
	ctx: z.RefinementCtx,
): void {
	if (!isFulfillmentAllowed(value.channel, value.fulfillment)) {
		ctx.addIssue({
			code: "custom",
			path: ["fulfillment"],
			message: `Fulfillment ${value.fulfillment} is not allowed for channel ${value.channel}`,
		});
	}
}

export const channelFulfillmentSchema = z
	.object({
		channel: salesChannelSchema,
		fulfillment: fulfillmentTypeSchema,
	})
	.superRefine(refineChannelFulfillment);

export type ChannelFulfillmentInput = z.infer<typeof channelFulfillmentSchema>;

export const MAX_MONEY_CENTS = 100_000_000;
export const MAX_STOCK_QUANTITY = 1_000_000;

export const moneyCentsSchema = z.number().int().min(0).max(MAX_MONEY_CENTS);
export const stockQuantitySchema = z
	.number()
	.int()
	.min(0)
	.max(MAX_STOCK_QUANTITY);

export const variantCostInputSchema = z.object({
	channel: salesChannelSchema,
	sellingPrice: moneyCentsSchema,
	shippingCharged: moneyCentsSchema,
	cogs: moneyCentsSchema,
	prepAndLabel: moneyCentsSchema,
	channelInbound: moneyCentsSchema,
	shippingCost: moneyCentsSchema,
	inboundWarehouse: moneyCentsSchema,
	otherCosts: moneyCentsSchema,
});

export type VariantCostInput = z.infer<typeof variantCostInputSchema>;

export const MAX_LOOKUP_NAME_LENGTH = 100;
export const UNASSIGNED_LOOKUP_NAME = "Unassigned";
export const UNASSIGNED_LOOKUP_NAME_KEY = "unassigned";

/** Trims and collapses internal whitespace runs to a single space. */
export function normalizeLookupName(value: string): string {
	return value.trim().replace(/\s+/g, " ");
}

/** Returns true when a normalized lookup name matches the reserved system "Unassigned" key. */
export function isReservedUnassignedLookupName(value: string): boolean {
	return (
		normalizeLookupName(value).toLowerCase() === UNASSIGNED_LOOKUP_NAME_KEY
	);
}

export const lookupNameSchema = z
	.string()
	.transform(normalizeLookupName)
	.pipe(
		z
			.string()
			.min(1)
			.max(MAX_LOOKUP_NAME_LENGTH)
			.refine((val) => !isReservedUnassignedLookupName(val), {
				message: `"${UNASSIGNED_LOOKUP_NAME}" is reserved and cannot be created manually.`,
			}),
	);

export const createLookupSchema = z.object({
	name: lookupNameSchema,
});

export const lookupListQuerySchema = z.object({
	search: z.string().trim().max(100).optional(),
	limit: z.preprocess(
		(val) => (val === "" || val === undefined ? undefined : val),
		z.coerce.number().int().min(1).max(100).default(50),
	),
});

export interface LookupItem {
	id: string;
	name: string;
}

export type CreateLookupInput = z.infer<typeof createLookupSchema>;
export type LookupListQuery = z.infer<typeof lookupListQuerySchema>;
