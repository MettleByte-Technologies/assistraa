import { z } from "zod";

export const SALES_CHANNELS = ["AMAZON", "SHOPIFY", "WALMART"] as const;
export const salesChannelSchema = z.enum(SALES_CHANNELS);
export type SalesChannel = z.infer<typeof salesChannelSchema>;

export const CHANNEL_FEE_PERCENTS: Record<SalesChannel, number> = {
	AMAZON: 15,
	SHOPIFY: 4,
	WALMART: 15,
};

export const FULFILLMENT_TYPES = ["DROPSHIP", "FBA", "FBM", "WFS"] as const;
export const fulfillmentTypeSchema = z.enum(FULFILLMENT_TYPES);
export type FulfillmentType = z.infer<typeof fulfillmentTypeSchema>;

export const STOCK_STATUSES = [
	"OUT_OF_STOCK",
	"LOW_STOCK",
	"IN_STOCK",
] as const;
export const stockStatusSchema = z.enum(STOCK_STATUSES);
export type StockStatus = z.infer<typeof stockStatusSchema>;

export interface StockStatusRange {
	readonly min: number;
	readonly max: number | null;
}

/** Inclusive stock status bounds; null max means no upper limit. */
export const STOCK_STATUS_RANGES: Record<StockStatus, StockStatusRange> = {
	OUT_OF_STOCK: { min: 0, max: 0 },
	LOW_STOCK: { min: 1, max: 10 },
	IN_STOCK: { min: 11, max: null },
};
