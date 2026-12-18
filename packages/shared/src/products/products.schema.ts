import { z } from "zod";
import { paginationQuerySchema } from "../api/pagination";
import {
	type FulfillmentType,
	fulfillmentTypeSchema,
	type SalesChannel,
	salesChannelSchema,
	stockStatusSchema,
} from "../ecommerce/ecommerce.enums";
import {
	isFulfillmentAllowed,
	moneyCentsSchema,
	normalizeLookupName,
} from "../ecommerce/ecommerce.schema";
import type { MediaAssetDto } from "../media/media.schema";
import { normalizeHttpUrl } from "../url";
import {
	dedupeKeywords,
	getRichTextVisibleLength,
	PRODUCT_CONTENT_LIMITS,
} from "./product-content";

function emptyStringToUndefined(val: unknown): unknown {
	if (typeof val === "string") {
		const trimmed = val.trim();
		return trimmed.length === 0 ? undefined : trimmed;
	}
	return val;
}

function emptyOrNullToNull(val: unknown): unknown {
	if (val === null) {
		return null;
	}
	if (typeof val === "string") {
		const trimmed = val.trim();
		return trimmed.length === 0 ? null : trimmed;
	}
	return val;
}

const UPC_REGEX = /^\d{12,14}$/;
export const ASIN_REGEX = /^[A-Za-z0-9]{1,20}$/;
export const MAX_PRODUCT_NAME_LENGTH = 200;
export const MAX_VARIANT_NAME_LENGTH = 100;
export const MAX_SKU_LENGTH = 64;

export const productNameSchema = z
	.string()
	.transform(normalizeLookupName)
	.pipe(z.string().min(1).max(MAX_PRODUCT_NAME_LENGTH));

export const variantNameSchema = z
	.string()
	.transform(normalizeLookupName)
	.pipe(z.string().min(1).max(MAX_VARIANT_NAME_LENGTH));

export const variantSkuSchema = z
	.string()
	.trim()
	.min(1)
	.max(MAX_SKU_LENGTH)
	.refine((val) => !/\s/.test(val), {
		message: "SKU must not contain spaces",
	});

export const upcSchema = z
	.string()
	.trim()
	.regex(UPC_REGEX, "UPC must be 12 to 14 digits");

const optionalAsinCreateSchema = z.preprocess(
	emptyStringToUndefined,
	z
		.string()
		.regex(ASIN_REGEX, "ASIN must be 1 to 20 letters or digits")
		.optional(),
);

const optionalAsinUpdateSchema = z.preprocess(
	emptyOrNullToNull,
	z
		.string()
		.regex(ASIN_REGEX, "ASIN must be 1 to 20 letters or digits")
		.nullable()
		.optional(),
);

export const productLinkSchema = z
	.string()
	.trim()
	.overwrite(normalizeHttpUrl)
	.max(2048)
	.url("Invalid URL")
	.refine((val) => {
		try {
			const protocol = new URL(val).protocol;
			return protocol === "http:" || protocol === "https:";
		} catch {
			return false;
		}
	}, "Link must be an http or https URL");

const optionalDescriptionCreateSchema = z.preprocess(
	emptyStringToUndefined,
	z.string().max(2000).optional(),
);

const optionalDescriptionUpdateSchema = z.preprocess(
	emptyOrNullToNull,
	z.string().max(2000).nullable().optional(),
);

export const variantInputSchema = z.object({
	id: z.uuid().optional(),
	variantTypeId: z.uuid(),
	name: variantNameSchema,
	sku: variantSkuSchema,
	sellingPrice: moneyCentsSchema,
	shippingCharged: moneyCentsSchema.default(0),
	mapPrice: moneyCentsSchema.nullable().optional(),
	cogs: moneyCentsSchema.default(0),
	prepAndLabel: moneyCentsSchema.default(0),
	channelInbound: moneyCentsSchema.default(0),
	shippingCost: moneyCentsSchema.default(0),
	inboundWarehouse: moneyCentsSchema.default(0),
	otherCosts: moneyCentsSchema.default(0),
	imageAssetId: z.uuid().nullable().optional(),
});

export type VariantInput = z.infer<typeof variantInputSchema>;

function refineUniqueVariantSkus(
	variants: readonly { sku: string }[],
	ctx: z.RefinementCtx,
): void {
	const seen = new Map<string, number>();
	for (let i = 0; i < variants.length; i++) {
		const item = variants[i];
		if (!item) continue;
		const key = item.sku.toLowerCase();
		if (seen.has(key)) {
			ctx.addIssue({
				code: "custom",
				path: ["variants", i, "sku"],
				message: `Duplicate SKU "${item.sku}" in request`,
			});
		} else {
			seen.set(key, i);
		}
	}
}

export const productBasicInfoBaseSchema = z.object({
	name: productNameSchema,
	brandId: z.uuid(),
	productCategoryId: z.uuid(),
	upc: upcSchema,
	asin: optionalAsinCreateSchema,
	salesChannel: salesChannelSchema,
	fulfillment: fulfillmentTypeSchema,
	links: z.array(productLinkSchema).max(10).default([]),
	description: optionalDescriptionCreateSchema,
	imageAssetId: z.uuid().nullable().optional(),
});

export const productBasicInfoSchema = productBasicInfoBaseSchema.superRefine(
	(data, ctx) => {
		if (!isFulfillmentAllowed(data.salesChannel, data.fulfillment)) {
			ctx.addIssue({
				code: "custom",
				path: ["fulfillment"],
				message: `Fulfillment ${data.fulfillment} is not allowed for channel ${data.salesChannel}`,
			});
		}
	},
);

export const productVariantsStepBaseSchema = z.object({
	variants: z.array(variantInputSchema).min(1).max(50),
});

export const productVariantsStepSchema =
	productVariantsStepBaseSchema.superRefine((data, ctx) => {
		refineUniqueVariantSkus(data.variants, ctx);
	});

export const faqInputSchema = z.object({
	question: z.string().trim().min(1).max(300),
	answer: z.string().trim().min(1).max(2000),
});

export type FaqInput = z.infer<typeof faqInputSchema>;

export const productFaqStepSchema = z.object({
	faqs: z.array(faqInputSchema).max(20).default([]),
});

export const productKeywordSchema = z
	.string()
	.trim()
	.min(PRODUCT_CONTENT_LIMITS.keywordMinLength)
	.max(PRODUCT_CONTENT_LIMITS.keywordMaxLength)
	.refine((val) => !/[,\r\n]/.test(val), {
		message: "Keyword cannot contain commas or newlines",
	});

export const productKeywordsArraySchema = z
	.array(productKeywordSchema)
	.max(PRODUCT_CONTENT_LIMITS.keywordsMaxCount)
	.transform(dedupeKeywords);

const rawHtmlFieldSchema = z.preprocess(
	emptyOrNullToNull,
	z.string().max(PRODUCT_CONTENT_LIMITS.rawHtmlMax).nullable().optional(),
);

export const contentInputSchema = z.object({
	title: rawHtmlFieldSchema,
	subtitle: rawHtmlFieldSchema,
	about: rawHtmlFieldSchema,
	description: rawHtmlFieldSchema,
	aplusContent: rawHtmlFieldSchema,
	keywords: productKeywordsArraySchema.default([]),
});

export type ContentInput = z.infer<typeof contentInputSchema>;

function visibleMaxHtmlFieldSchema(maxVisible: number, label: string) {
	return rawHtmlFieldSchema.refine(
		(val) =>
			val === undefined ||
			val === null ||
			getRichTextVisibleLength(val) <= maxVisible,
		{
			message: `${label} must be at most ${maxVisible} characters`,
		},
	);
}

export const productContentStepSchema = z.object({
	content: z.object({
		title: visibleMaxHtmlFieldSchema(
			PRODUCT_CONTENT_LIMITS.titleVisibleMax,
			"Product title",
		),
		subtitle: visibleMaxHtmlFieldSchema(
			PRODUCT_CONTENT_LIMITS.subtitleVisibleMax,
			"Product subtitle",
		),
		about: visibleMaxHtmlFieldSchema(
			PRODUCT_CONTENT_LIMITS.richVisibleMax,
			"About product",
		),
		description: visibleMaxHtmlFieldSchema(
			PRODUCT_CONTENT_LIMITS.richVisibleMax,
			"Product description",
		),
		aplusContent: visibleMaxHtmlFieldSchema(
			PRODUCT_CONTENT_LIMITS.richVisibleMax,
			"Product A+ content",
		),
		keywords: productKeywordsArraySchema.default([]),
	}),
});

export const createProductSchema = productBasicInfoBaseSchema
	.extend(productVariantsStepBaseSchema.shape)
	.extend(productFaqStepSchema.shape)
	.extend({
		content: contentInputSchema.optional(),
	})
	.superRefine((data, ctx) => {
		if (!isFulfillmentAllowed(data.salesChannel, data.fulfillment)) {
			ctx.addIssue({
				code: "custom",
				path: ["fulfillment"],
				message: `Fulfillment ${data.fulfillment} is not allowed for channel ${data.salesChannel}`,
			});
		}
		refineUniqueVariantSkus(data.variants, ctx);
	});

export type CreateProductInput = z.infer<typeof createProductSchema>;

export const updateProductSchema = z
	.object({
		name: productNameSchema.optional(),
		brandId: z.uuid().optional(),
		productCategoryId: z.uuid().optional(),
		upc: upcSchema.optional(),
		asin: optionalAsinUpdateSchema,
		salesChannel: salesChannelSchema.optional(),
		fulfillment: fulfillmentTypeSchema.optional(),
		links: z.array(productLinkSchema).max(10).optional(),
		description: optionalDescriptionUpdateSchema,
		imageAssetId: z.uuid().nullable().optional(),
		variants: z.array(variantInputSchema).min(1).max(50).optional(),
		faqs: z.array(faqInputSchema).max(20).optional(),
		content: contentInputSchema.optional(),
	})
	.superRefine((data, ctx) => {
		if (
			data.salesChannel !== undefined &&
			data.fulfillment !== undefined &&
			!isFulfillmentAllowed(data.salesChannel, data.fulfillment)
		) {
			ctx.addIssue({
				code: "custom",
				path: ["fulfillment"],
				message: `Fulfillment ${data.fulfillment} is not allowed for channel ${data.salesChannel}`,
			});
		}
		if (data.variants !== undefined) {
			refineUniqueVariantSkus(data.variants, ctx);
		}
	})
	.refine((data) => Object.values(data).some((v) => v !== undefined), {
		message: "At least one field must be provided",
	});

export type UpdateProductInput = z.infer<typeof updateProductSchema>;

export const productIdParamSchema = z.object({
	id: z.uuid(),
});

export const MAX_PRODUCT_BULK_IDS = 100;

export const bulkDeleteProductsSchema = z.object({
	productIds: z
		.array(z.uuid())
		.min(1, "Select at least one product")
		.max(
			MAX_PRODUCT_BULK_IDS,
			`Cannot process more than ${MAX_PRODUCT_BULK_IDS} products at once`,
		)
		.transform((ids) => Array.from(new Set(ids))),
});

export type BulkDeleteProductsInput = z.infer<typeof bulkDeleteProductsSchema>;

export const PRODUCT_SORT_FIELDS = ["name", "createdAt"] as const;
export const productSortFieldSchema = z.enum(PRODUCT_SORT_FIELDS);
export type ProductSortField = z.infer<typeof productSortFieldSchema>;

export const PRODUCT_SORT_DIRS = ["asc", "desc"] as const;
export const productSortDirSchema = z.enum(PRODUCT_SORT_DIRS);
export type ProductSortDir = z.infer<typeof productSortDirSchema>;

export const productListQuerySchema = paginationQuerySchema.extend({
	search: z.preprocess(
		emptyStringToUndefined,
		z.string().trim().max(100).optional(),
	),
	status: z.preprocess(emptyStringToUndefined, stockStatusSchema.optional()),
	brandId: z.preprocess(emptyStringToUndefined, z.uuid().optional()),
	sku: z.preprocess(
		emptyStringToUndefined,
		z.string().trim().min(1).max(64).optional(),
	),
	fulfillment: z.preprocess(
		emptyStringToUndefined,
		fulfillmentTypeSchema.optional(),
	),
	sortBy: productSortFieldSchema.default("createdAt"),
	sortDir: productSortDirSchema.default("desc"),
});

export type ProductListQuery = z.infer<typeof productListQuerySchema>;

export const skuListQuerySchema = z.object({
	search: z.preprocess(
		emptyStringToUndefined,
		z.string().trim().max(64).optional(),
	),
	limit: z.preprocess(
		(val) => (val === "" || val === undefined ? undefined : val),
		z.coerce.number().int().min(1).max(50).default(20),
	),
});

export type SkuListQuery = z.infer<typeof skuListQuerySchema>;

export interface ProductListVariantDto {
	id: string;
	name: string;
	sku: string;
	sellingPrice: number;
}

export interface ProductListItemDto {
	id: string;
	name: string;
	asin: string | null;
	image: string | null;
	brand: {
		id: string;
		name: string;
	};
	salesChannel: SalesChannel;
	fulfillment: FulfillmentType;
	minSellingPrice: number;
	variantCount: number;
	variants: ProductListVariantDto[];
	totalStock: number;
	createdAt: string;
}

export interface ProductVariantDto {
	id: string;
	variantTypeId: string;
	variantType: {
		id: string;
		name: string;
	};
	name: string;
	sku: string;
	position: number;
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
	image: MediaAssetDto | null;
	createdAt: string;
	updatedAt: string;
}

export interface ProductFaqDto {
	id: string;
	question: string;
	answer: string;
}

export interface ProductContentDto {
	title: string | null;
	subtitle: string | null;
	about: string | null;
	description: string | null;
	aplusContent: string | null;
	keywords: string[];
}

export interface ProductDetailDto {
	id: string;
	workspaceId: string;
	brandId: string;
	brand: {
		id: string;
		name: string;
	};
	productCategoryId: string;
	productCategory: {
		id: string;
		name: string;
	};
	name: string;
	upc: string | null;
	asin: string | null;
	salesChannel: SalesChannel;
	fulfillment: FulfillmentType;
	links: string[];
	description: string | null;
	image: MediaAssetDto | null;
	variants: ProductVariantDto[];
	faqs: ProductFaqDto[];
	content: ProductContentDto;
	createdById: string;
	createdAt: string;
	updatedAt: string;
}

export interface SkuListItemDto {
	sku: string;
}
