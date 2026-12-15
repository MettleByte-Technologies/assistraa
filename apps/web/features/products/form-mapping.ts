import {
	type CreateProductInput,
	calculateVariantCosts,
	createProductSchema,
	type FulfillmentType,
	moneyCentsSchema,
	type ProductDetailDto,
	type ProductVariantDto,
	parseMoneyToCents,
	productContentStepSchema,
	type SalesChannel,
	type UpdateProductInput,
} from "@workspace/shared";
import type { FieldErrors, Resolver } from "react-hook-form";
import type { ImageUploadValue } from "./components/image-upload";

export interface VariantFormValues {
	id?: string;
	variantTypeId: string;
	variantTypeName: string;
	name: string;
	sku: string;
	image: ImageUploadValue | null;
	sellingPrice: string;
	shippingCharged: string;
	mapPrice: string;
	cogs: string;
	prepAndLabel: string;
	channelInbound: string;
	shippingCost: string;
	inboundWarehouse: string;
	otherCosts: string;
}

export interface FaqFormValues {
	question: string;
	answer: string;
}

export interface ProductContentFormValues {
	title: string;
	subtitle: string;
	about: string;
	description: string;
	aplusContent: string;
	keywords: string[];
}

export interface ProductFormValues {
	brandId: string;
	brandName: string;
	productCategoryId: string;
	productCategoryName: string;
	name: string;
	upc: string;
	asin: string;
	salesChannel: SalesChannel | "";
	fulfillment: FulfillmentType | "";
	links: string[];
	description: string;
	image: ImageUploadValue | null;
	variants: VariantFormValues[];
	faqs: FaqFormValues[];
	content: ProductContentFormValues;
}

export function createEmptyVariantFormValues(): VariantFormValues {
	return {
		variantTypeId: "",
		variantTypeName: "",
		name: "",
		sku: "",
		image: null,
		sellingPrice: "",
		shippingCharged: "",
		mapPrice: "",
		cogs: "",
		prepAndLabel: "",
		channelInbound: "",
		shippingCost: "",
		inboundWarehouse: "",
		otherCosts: "",
	};
}

export function createDefaultProductFormValues(): ProductFormValues {
	return {
		brandId: "",
		brandName: "",
		productCategoryId: "",
		productCategoryName: "",
		name: "",
		upc: "",
		asin: "",
		salesChannel: "AMAZON",
		fulfillment: "FBA",
		links: [],
		description: "",
		image: null,
		variants: [createEmptyVariantFormValues()],
		faqs: [],
		content: {
			title: "",
			subtitle: "",
			about: "",
			description: "",
			aplusContent: "",
			keywords: [],
		},
	};
}

export function stripEmptyFaqs(
	faqs: readonly FaqFormValues[] | undefined,
): FaqFormValues[] {
	return (faqs ?? []).filter(
		(faq) => faq.question.trim().length > 0 || faq.answer.trim().length > 0,
	);
}

export function centsToMoneyString(cents: number | null | undefined): string {
	if (cents === null || cents === undefined) return "";
	return (cents / 100).toFixed(2);
}

export function tryParseOptionalMoneyToCents(
	raw: string,
	defaultWhenEmpty: number,
): { ok: true; cents: number } | { ok: false; message: string } {
	const trimmed = raw.trim();
	if (trimmed.length === 0) {
		return { ok: true, cents: defaultWhenEmpty };
	}
	try {
		const cents = parseMoneyToCents(trimmed);
		const check = moneyCentsSchema.safeParse(cents);
		if (!check.success) {
			return { ok: false, message: "Amount exceeds maximum allowed value." };
		}
		return { ok: true, cents: check.data };
	} catch {
		return {
			ok: false,
			message: "Enter a valid dollar amount (up to 2 decimals).",
		};
	}
}

function setNestedError(
	errors: Record<string, unknown>,
	path: Array<string | number>,
	message: string,
): void {
	let cursor = errors;
	for (let i = 0; i < path.length - 1; i++) {
		const seg = path[i];
		if (seg === undefined) continue;
		const key = String(seg);
		if (typeof cursor[key] !== "object" || cursor[key] === null) {
			cursor[key] = typeof path[i + 1] === "number" ? [] : {};
		}
		cursor = cursor[key] as Record<string, unknown>;
	}
	const last = path[path.length - 1];
	if (last !== undefined && !cursor[String(last)]) {
		cursor[String(last)] = { type: "validation", message };
	}
}

const COST_FIELDS_DEFAULT_ZERO = [
	"shippingCharged",
	"cogs",
	"prepAndLabel",
	"channelInbound",
	"shippingCost",
	"inboundWarehouse",
	"otherCosts",
] as const;

export function buildVariantInput(
	variant: VariantFormValues,
	index: number,
	errors: Record<string, unknown>,
) {
	let sellingPrice = 0;
	const sellingTrimmed = variant.sellingPrice.trim();
	if (sellingTrimmed.length === 0) {
		setNestedError(
			errors,
			["variants", index, "sellingPrice"],
			"Selling price is required.",
		);
	} else {
		const parsed = tryParseOptionalMoneyToCents(sellingTrimmed, 0);
		if (!parsed.ok) {
			setNestedError(
				errors,
				["variants", index, "sellingPrice"],
				parsed.message,
			);
		} else {
			sellingPrice = parsed.cents;
		}
	}

	let mapPrice: number | null = null;
	if (variant.mapPrice.trim().length > 0) {
		const parsed = tryParseOptionalMoneyToCents(variant.mapPrice, 0);
		if (!parsed.ok) {
			setNestedError(errors, ["variants", index, "mapPrice"], parsed.message);
		} else {
			mapPrice = parsed.cents;
		}
	}

	const costValues: Record<(typeof COST_FIELDS_DEFAULT_ZERO)[number], number> =
		{
			shippingCharged: 0,
			cogs: 0,
			prepAndLabel: 0,
			channelInbound: 0,
			shippingCost: 0,
			inboundWarehouse: 0,
			otherCosts: 0,
		};

	for (const field of COST_FIELDS_DEFAULT_ZERO) {
		const parsed = tryParseOptionalMoneyToCents(variant[field], 0);
		if (!parsed.ok) {
			setNestedError(errors, ["variants", index, field], parsed.message);
		} else {
			costValues[field] = parsed.cents;
		}
	}

	return {
		...(variant.id ? { id: variant.id } : {}),
		variantTypeId: variant.variantTypeId,
		name: variant.name,
		sku: variant.sku,
		imageAssetId: variant.image?.id ?? null,
		sellingPrice,
		mapPrice,
		...costValues,
	};
}

export function toCreateProductPayload(
	values: ProductFormValues,
): CreateProductInput {
	const raw = {
		brandId: values.brandId,
		productCategoryId: values.productCategoryId,
		name: values.name,
		upc: values.upc,
		asin: values.asin,
		salesChannel: values.salesChannel,
		fulfillment: values.fulfillment,
		links: values.links,
		description: values.description,
		imageAssetId: values.image?.id ?? null,
		variants: values.variants.map((v) => buildVariantInput(v, 0, {})),
		faqs: stripEmptyFaqs(values.faqs),
		content: {
			title: values.content.title,
			subtitle: values.content.subtitle,
			about: values.content.about,
			description: values.content.description,
			aplusContent: values.content.aplusContent,
			keywords: values.content.keywords,
		},
	};
	return createProductSchema.parse(raw);
}

export function toUpdateProductPayload(
	values: ProductFormValues,
): UpdateProductInput {
	const parsed = toCreateProductPayload(values);
	return {
		...parsed,
		asin: parsed.asin ?? null,
		description: parsed.description ?? null,
		imageAssetId: parsed.imageAssetId ?? null,
	};
}

export const productFormResolver: Resolver<ProductFormValues> = async (
	values,
) => {
	const errors: Record<string, unknown> = {};
	const candidate = {
		brandId: values.brandId,
		productCategoryId: values.productCategoryId,
		name: values.name,
		upc: values.upc,
		asin: values.asin,
		salesChannel: values.salesChannel,
		fulfillment: values.fulfillment,
		links: values.links,
		description: values.description,
		imageAssetId: values.image?.id ?? null,
		variants: values.variants.map((v, index) =>
			buildVariantInput(v, index, errors),
		),
		faqs: stripEmptyFaqs(values.faqs),
		content: {
			title: values.content.title,
			subtitle: values.content.subtitle,
			about: values.content.about,
			description: values.content.description,
			aplusContent: values.content.aplusContent,
			keywords: values.content.keywords,
		},
	};

	const result = createProductSchema.safeParse(candidate);
	if (!result.success) {
		for (const issue of result.error.issues) {
			const path = issue.path.filter(
				(seg): seg is string | number =>
					typeof seg === "string" || typeof seg === "number",
			);
			if (path.length > 0) {
				setNestedError(errors, path, issue.message);
			}
		}
	}

	const contentResult = productContentStepSchema.safeParse({
		content: candidate.content,
	});
	if (!contentResult.success) {
		for (const issue of contentResult.error.issues) {
			const path = issue.path.filter(
				(seg): seg is string | number =>
					typeof seg === "string" || typeof seg === "number",
			);
			if (path.length > 0) {
				setNestedError(errors, path, issue.message);
			}
		}
	}

	if (Object.keys(errors).length > 0) {
		return {
			values: {},
			errors: errors as FieldErrors<ProductFormValues>,
		};
	}

	return {
		values,
		errors: {},
	};
};

export function productDetailToFormValues(
	dto: ProductDetailDto,
): ProductFormValues {
	return {
		brandId: dto.brandId,
		brandName: dto.brand.name,
		productCategoryId: dto.productCategoryId,
		productCategoryName: dto.productCategory.name,
		name: dto.name,
		upc: dto.upc ?? "",
		asin: dto.asin ?? "",
		salesChannel: dto.salesChannel,
		fulfillment: dto.fulfillment,
		links: dto.links,
		description: dto.description ?? "",
		image: dto.image
			? { id: dto.image.id, thumbnailUrl: dto.image.thumbnailUrl }
			: null,
		variants: dto.variants.map((v) => ({
			id: v.id,
			variantTypeId: v.variantTypeId,
			variantTypeName: v.variantType.name,
			name: v.name,
			sku: v.sku,
			image: v.image
				? { id: v.image.id, thumbnailUrl: v.image.thumbnailUrl }
				: null,
			sellingPrice: centsToMoneyString(v.sellingPrice),
			shippingCharged: centsToMoneyString(v.shippingCharged),
			mapPrice: centsToMoneyString(v.mapPrice),
			cogs: centsToMoneyString(v.cogs),
			prepAndLabel: centsToMoneyString(v.prepAndLabel),
			channelInbound: centsToMoneyString(v.channelInbound),
			shippingCost: centsToMoneyString(v.shippingCost),
			inboundWarehouse: centsToMoneyString(v.inboundWarehouse),
			otherCosts: centsToMoneyString(v.otherCosts),
		})),
		faqs: dto.faqs.map((f) => ({
			question: f.question,
			answer: f.answer,
		})),
		content: {
			title: dto.content.title ?? "",
			subtitle: dto.content.subtitle ?? "",
			about: dto.content.about ?? "",
			description: dto.content.description ?? "",
			aplusContent: dto.content.aplusContent ?? "",
			keywords: dto.content.keywords,
		},
	};
}

export function formValuesToDetailPreview(
	values: ProductFormValues,
	workspaceId: string,
): ProductDetailDto {
	const channel: SalesChannel = values.salesChannel || "AMAZON";
	const fulfillment: FulfillmentType = values.fulfillment || "DROPSHIP";
	const nowIso = new Date().toISOString();

	const variants: ProductVariantDto[] = values.variants.map((v, index) => {
		const sellingPrice = tryParseOptionalMoneyToCents(v.sellingPrice, 0);
		const shippingCharged = tryParseOptionalMoneyToCents(v.shippingCharged, 0);
		const mapPrice =
			v.mapPrice.trim().length > 0
				? tryParseOptionalMoneyToCents(v.mapPrice, 0)
				: null;
		const cogs = tryParseOptionalMoneyToCents(v.cogs, 0);
		const prepAndLabel = tryParseOptionalMoneyToCents(v.prepAndLabel, 0);
		const channelInbound = tryParseOptionalMoneyToCents(v.channelInbound, 0);
		const shippingCost = tryParseOptionalMoneyToCents(v.shippingCost, 0);
		const inboundWarehouse = tryParseOptionalMoneyToCents(
			v.inboundWarehouse,
			0,
		);
		const otherCosts = tryParseOptionalMoneyToCents(v.otherCosts, 0);

		const sPrice = sellingPrice.ok ? sellingPrice.cents : 0;
		const sCharged = shippingCharged.ok ? shippingCharged.cents : 0;
		const mPrice = mapPrice?.ok ? mapPrice.cents : null;
		const cogsCents = cogs.ok ? cogs.cents : 0;
		const prepCents = prepAndLabel.ok ? prepAndLabel.cents : 0;
		const inboundChCents = channelInbound.ok ? channelInbound.cents : 0;
		const shipCostCents = shippingCost.ok ? shippingCost.cents : 0;
		const inboundWhCents = inboundWarehouse.ok ? inboundWarehouse.cents : 0;
		const otherCents = otherCosts.ok ? otherCosts.cents : 0;

		const calc = calculateVariantCosts({
			channel,
			sellingPrice: sPrice,
			shippingCharged: sCharged,
			cogs: cogsCents,
			prepAndLabel: prepCents,
			channelInbound: inboundChCents,
			shippingCost: shipCostCents,
			inboundWarehouse: inboundWhCents,
			otherCosts: otherCents,
		});

		return {
			id: v.id ?? `preview-${index}`,
			variantTypeId: v.variantTypeId,
			variantType: {
				id: v.variantTypeId,
				name: v.variantTypeName || "—",
			},
			name: v.name,
			sku: v.sku,
			position: index,
			sellingPrice: sPrice,
			shippingCharged: sCharged,
			mapPrice: mPrice,
			cogs: cogsCents,
			prepAndLabel: prepCents,
			channelInbound: inboundChCents,
			shippingCost: shipCostCents,
			inboundWarehouse: inboundWhCents,
			otherCosts: otherCents,
			salesPrice: calc.salesPrice,
			sellerFee: calc.sellerFee,
			totalCosts: calc.totalCosts,
			marginAmount: calc.marginAmount,
			marginPercent: calc.marginPercent,
			image: v.image
				? {
						id: v.image.id,
						url: v.image.thumbnailUrl,
						thumbnailUrl: v.image.thumbnailUrl,
						width: null,
						height: null,
					}
				: null,
			createdAt: nowIso,
			updatedAt: nowIso,
		};
	});

	return {
		id: "preview",
		workspaceId,
		brandId: values.brandId,
		brand: { id: values.brandId, name: values.brandName || "—" },
		productCategoryId: values.productCategoryId,
		productCategory: {
			id: values.productCategoryId,
			name: values.productCategoryName || "—",
		},
		name: values.name,
		upc: values.upc,
		asin: values.asin.trim() || null,
		salesChannel: channel,
		fulfillment,
		links: values.links,
		description: values.description.trim() || null,
		image: values.image
			? {
					id: values.image.id,
					url: values.image.thumbnailUrl,
					thumbnailUrl: values.image.thumbnailUrl,
					width: null,
					height: null,
				}
			: null,
		variants,
		faqs: stripEmptyFaqs(values.faqs).map((faq, index) => ({
			id: `preview-faq-${index}`,
			question: faq.question.trim(),
			answer: faq.answer.trim(),
		})),
		content: {
			title: values.content.title.trim() || null,
			subtitle: values.content.subtitle.trim() || null,
			about: values.content.about.trim() || null,
			description: values.content.description.trim() || null,
			aplusContent: values.content.aplusContent.trim() || null,
			keywords: values.content.keywords,
		},
		createdById: "",
		createdAt: nowIso,
		updatedAt: nowIso,
	};
}
