import { z } from "zod";
import { paginationQuerySchema } from "../api/pagination";
import type {
	FulfillmentType,
	SalesChannel,
} from "../ecommerce/ecommerce.enums";
import {
	MAX_MONEY_CENTS,
	moneyCentsSchema,
} from "../ecommerce/ecommerce.schema";

export const MAX_MARGIN_BULK_IDS = 100;

/**
 * The Variant cost columns the Margin module can edit. Single source of truth
 * for the PATCH schema, the table cells, and the CSV export.
 */
export const MARGIN_EDITABLE_FIELDS = [
	"sellingPrice",
	"shippingCharged",
	"mapPrice",
	"cogs",
	"prepAndLabel",
	"channelInbound",
	"shippingCost",
	"inboundWarehouse",
	"otherCosts",
] as const;

export type MarginEditableField = (typeof MARGIN_EDITABLE_FIELDS)[number];

export const MARGIN_EDITABLE_FIELD_LABELS: Record<MarginEditableField, string> =
	{
		sellingPrice: "Selling Price",
		shippingCharged: "Shipping Charge",
		mapPrice: "MAP",
		cogs: "COGS",
		prepAndLabel: "Prep & Label",
		channelInbound: "Channel Inbound",
		shippingCost: "Shipping Cost",
		inboundWarehouse: "Inbound Warehouse",
		otherCosts: "Other costs",
	};

const marginCostFieldsShape = {
	sellingPrice: moneyCentsSchema,
	shippingCharged: moneyCentsSchema,
	mapPrice: moneyCentsSchema.nullable(),
	cogs: moneyCentsSchema,
	prepAndLabel: moneyCentsSchema,
	channelInbound: moneyCentsSchema,
	shippingCost: moneyCentsSchema,
	inboundWarehouse: moneyCentsSchema,
	otherCosts: moneyCentsSchema,
};

export const updateMarginCostsSchema = z
	.object(marginCostFieldsShape)
	.partial()
	.refine((data) => Object.values(data).some((value) => value !== undefined), {
		message: "At least one field must be provided",
	});

export type UpdateMarginCostsInput = z.infer<typeof updateMarginCostsSchema>;

function emptyStringToUndefined(val: unknown): unknown {
	if (typeof val === "string") {
		const trimmed = val.trim();
		return trimmed.length === 0 ? undefined : trimmed;
	}
	return val;
}

export const MARGIN_SORT_FIELDS = [
	"sku",
	"productName",
	"sellingPrice",
	"updatedAt",
] as const;
export const marginSortFieldSchema = z.enum(MARGIN_SORT_FIELDS);
export type MarginSortField = z.infer<typeof marginSortFieldSchema>;

export const MARGIN_SORT_ORDERS = ["asc", "desc"] as const;
export const marginSortOrderSchema = z.enum(MARGIN_SORT_ORDERS);
export type MarginSortOrder = z.infer<typeof marginSortOrderSchema>;

export const marginFilterQuerySchema = z.object({
	brandId: z.preprocess(emptyStringToUndefined, z.uuid().optional()),
	asin: z.preprocess(emptyStringToUndefined, z.string().max(20).optional()),
	productName: z.preprocess(
		emptyStringToUndefined,
		z.string().max(200).optional(),
	),
	sku: z.preprocess(emptyStringToUndefined, z.string().max(64).optional()),
	cogs: z.preprocess(
		emptyStringToUndefined,
		z.coerce.number().int().min(0).max(MAX_MONEY_CENTS).optional(),
	),
	sortBy: z.preprocess(
		emptyStringToUndefined,
		marginSortFieldSchema.default("sku"),
	),
	sortOrder: z.preprocess(
		emptyStringToUndefined,
		marginSortOrderSchema.default("asc"),
	),
});

export const marginListQuerySchema = marginFilterQuerySchema.extend(
	paginationQuerySchema.shape,
);

export type MarginFilterQuery = z.infer<typeof marginFilterQuerySchema>;
export type MarginListQuery = z.infer<typeof marginListQuerySchema>;

const marginBulkIdsSchema = z
	.array(z.uuid())
	.min(1)
	.max(MAX_MARGIN_BULK_IDS)
	.transform((ids) => [...new Set(ids)]);

export const bulkUpdateMarginSchema = z
	.object({
		ids: marginBulkIdsSchema,
		sellingPrice: moneyCentsSchema.optional(),
		brandId: z.uuid().optional(),
	})
	.refine(
		(data) => data.sellingPrice !== undefined || data.brandId !== undefined,
		{ message: "At least one field must be provided" },
	);

export const bulkDeleteMarginSchema = z.object({
	ids: marginBulkIdsSchema,
});

export const marginVariantIdParamSchema = z.object({
	variantId: z.uuid(),
});

export type BulkUpdateMarginInput = z.infer<typeof bulkUpdateMarginSchema>;
export type BulkDeleteMarginInput = z.infer<typeof bulkDeleteMarginSchema>;
export type MarginVariantIdParam = z.infer<typeof marginVariantIdParamSchema>;

/**
 * One table row: a variant with its product/brand identity, saved cost inputs
 * in cents, and the computed margin values from `calculateVariantCosts`.
 */
export interface MarginRowDto {
	variantId: string;
	brandName: string;
	sku: string;
	productName: string;
	variantName: string;
	fulfillment: FulfillmentType;
	channel: SalesChannel;
	sellingPrice: number;
	shippingCharged: number;
	mapPrice: number | null;
	cogs: number;
	prepAndLabel: number;
	channelInbound: number;
	shippingCost: number;
	inboundWarehouse: number;
	otherCosts: number;
	salesPrice: number;
	sellerFee: number;
	totalCosts: number;
	marginAmount: number;
	marginPercent: number | null;
}
