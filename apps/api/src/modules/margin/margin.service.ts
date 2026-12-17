import {
	type BulkDeleteMarginInput,
	type BulkUpdateMarginInput,
	buildMarginCsv,
	calculateVariantCosts,
	type MarginFilterQuery,
	type MarginListQuery,
	type MarginRowDto,
	type Paginated,
	type UpdateMarginCostsInput,
} from "@workspace/shared";
import type { Prisma, PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import {
	escapeLikePattern,
	resolveWorkspaceCatalogAccess,
} from "../catalog/catalog-lookup";

const MARGIN_ROW_INCLUDE = {
	product: {
		select: {
			name: true,
			salesChannel: true,
			fulfillment: true,
			brand: { select: { name: true } },
		},
	},
} satisfies Prisma.VariantInclude;

type MarginRowRecord = Prisma.VariantGetPayload<{
	include: typeof MARGIN_ROW_INCLUDE;
}>;

function toMarginRowDto(row: MarginRowRecord): MarginRowDto {
	const calculated = calculateVariantCosts({
		channel: row.product.salesChannel,
		sellingPrice: row.sellingPrice,
		shippingCharged: row.shippingCharged,
		cogs: row.cogs,
		prepAndLabel: row.prepAndLabel,
		channelInbound: row.channelInbound,
		shippingCost: row.shippingCost,
		inboundWarehouse: row.inboundWarehouse,
		otherCosts: row.otherCosts,
	});

	return {
		variantId: row.id,
		brandName: row.product.brand.name,
		sku: row.sku,
		productName: row.product.name,
		variantName: row.name,
		fulfillment: row.product.fulfillment,
		channel: row.product.salesChannel,
		sellingPrice: row.sellingPrice,
		shippingCharged: row.shippingCharged,
		mapPrice: row.mapPrice,
		cogs: row.cogs,
		prepAndLabel: row.prepAndLabel,
		channelInbound: row.channelInbound,
		shippingCost: row.shippingCost,
		inboundWarehouse: row.inboundWarehouse,
		otherCosts: row.otherCosts,
		salesPrice: calculated.salesPrice,
		sellerFee: calculated.sellerFee,
		totalCosts: calculated.totalCosts,
		marginAmount: calculated.marginAmount,
		marginPercent: calculated.marginPercent,
	};
}

function buildMarginWhere(
	workspaceId: string,
	query: MarginFilterQuery,
): Prisma.VariantWhereInput {
	const productWhere: Prisma.ProductWhereInput = { deletedAt: null };
	if (query.brandId) {
		productWhere.brandId = query.brandId;
	}
	if (query.asin) {
		productWhere.asin = {
			contains: escapeLikePattern(query.asin),
			mode: "insensitive",
		};
	}
	if (query.productName) {
		productWhere.name = {
			contains: escapeLikePattern(query.productName),
			mode: "insensitive",
		};
	}

	return {
		workspaceId,
		deletedAt: null,
		product: productWhere,
		...(query.sku
			? {
					sku: {
						contains: escapeLikePattern(query.sku),
						mode: "insensitive",
					},
				}
			: {}),
		...(query.cogs !== undefined ? { cogs: query.cogs } : {}),
	};
}

function buildMarginOrderBy(
	query: MarginFilterQuery,
): Prisma.VariantOrderByWithRelationInput[] {
	const order = query.sortOrder;
	const primary: Prisma.VariantOrderByWithRelationInput =
		query.sortBy === "productName"
			? { product: { name: order } }
			: query.sortBy === "sellingPrice"
				? { sellingPrice: order }
				: query.sortBy === "updatedAt"
					? { updatedAt: order }
					: { sku: order };
	return [primary, { id: "asc" }];
}

async function findMarginVariant(
	db: PrismaClient,
	workspaceId: string,
	variantId: string,
): Promise<MarginRowRecord> {
	const row = await db.variant.findFirst({
		where: {
			id: variantId,
			workspaceId,
			deletedAt: null,
			product: { deletedAt: null },
		},
		include: MARGIN_ROW_INCLUDE,
	});

	if (!row) {
		throw new AppError(404, "Variant not found");
	}

	return row;
}

export async function listMarginRows(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; query: MarginListQuery },
): Promise<Paginated<MarginRowDto>> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:read",
	);

	const { page, pageSize } = params.query;
	const where = buildMarginWhere(workspace.id, params.query);

	const [rows, total] = await Promise.all([
		db.variant.findMany({
			where,
			orderBy: buildMarginOrderBy(params.query),
			skip: (page - 1) * pageSize,
			take: pageSize,
			include: MARGIN_ROW_INCLUDE,
		}),
		db.variant.count({ where }),
	]);

	return {
		items: rows.map(toMarginRowDto),
		page,
		pageSize,
		total,
	};
}

export async function exportMarginCsv(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; query: MarginFilterQuery },
): Promise<string> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:read",
	);

	const rows = await db.variant.findMany({
		where: buildMarginWhere(workspace.id, params.query),
		orderBy: buildMarginOrderBy(params.query),
		include: MARGIN_ROW_INCLUDE,
	});

	return buildMarginCsv(rows.map(toMarginRowDto));
}

export async function updateMarginCosts(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		variantId: string;
		input: UpdateMarginCostsInput;
	},
): Promise<MarginRowDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:write",
	);

	const existing = await findMarginVariant(db, workspace.id, params.variantId);
	const input = params.input;

	const row = await db.variant.update({
		where: { id: existing.id },
		data: {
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
			...(input.otherCosts !== undefined
				? { otherCosts: input.otherCosts }
				: {}),
		},
		include: MARGIN_ROW_INCLUDE,
	});

	return toMarginRowDto(row);
}

export async function bulkUpdateMargin(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		input: BulkUpdateMarginInput;
	},
): Promise<{ updatedVariants: number; updatedProducts: number }> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:write",
	);

	const variants = await db.variant.findMany({
		where: {
			id: { in: params.input.ids },
			workspaceId: workspace.id,
			deletedAt: null,
			product: { deletedAt: null },
		},
		select: { id: true, productId: true },
	});

	if (variants.length !== params.input.ids.length) {
		throw new AppError(404, "Variant not found");
	}

	const productIds = [...new Set(variants.map((variant) => variant.productId))];

	if (params.input.brandId !== undefined) {
		const brand = await db.brand.findFirst({
			where: { id: params.input.brandId, workspaceId: workspace.id },
			select: { id: true },
		});
		if (!brand) {
			throw new AppError(
				400,
				"Brand does not belong to this workspace",
				"VALIDATION_ERROR",
				{ field: "brandId" },
			);
		}
	}

	await db.$transaction(async (tx) => {
		if (params.input.sellingPrice !== undefined) {
			await tx.variant.updateMany({
				where: {
					id: { in: params.input.ids },
					workspaceId: workspace.id,
					deletedAt: null,
				},
				data: { sellingPrice: params.input.sellingPrice },
			});
		}
		if (params.input.brandId !== undefined) {
			await tx.product.updateMany({
				where: {
					id: { in: productIds },
					workspaceId: workspace.id,
					deletedAt: null,
				},
				data: { brandId: params.input.brandId },
			});
		}
	});

	return {
		updatedVariants: variants.length,
		updatedProducts: params.input.brandId !== undefined ? productIds.length : 0,
	};
}

export async function bulkDeleteMargin(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		input: BulkDeleteMarginInput;
	},
): Promise<{ ids: string[] }> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:write",
	);

	const variants = await db.variant.findMany({
		where: {
			id: { in: params.input.ids },
			workspaceId: workspace.id,
			deletedAt: null,
			product: { deletedAt: null },
		},
		select: { id: true },
	});

	if (variants.length !== params.input.ids.length) {
		throw new AppError(404, "Variant not found");
	}

	const ids = variants.map((variant) => variant.id);
	await db.variant.updateMany({
		where: { id: { in: ids }, workspaceId: workspace.id, deletedAt: null },
		data: { deletedAt: new Date() },
	});

	return { ids };
}

function buildCopySku(baseSku: string, attempt: number): string {
	const suffix = attempt === 1 ? "-COPY" : `-COPY-${attempt}`;
	const maxBaseLen = 64 - suffix.length;
	return `${baseSku.slice(0, maxBaseLen)}${suffix}`;
}

export async function copyMarginVariant(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; variantId: string },
): Promise<MarginRowDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:write",
	);

	const source = await db.variant.findFirst({
		where: {
			id: params.variantId,
			workspaceId: workspace.id,
			deletedAt: null,
			product: { deletedAt: null },
		},
	});

	if (!source) {
		throw new AppError(404, "Variant not found");
	}

	const created = await db.$transaction(async (tx) => {
		const activeSkus = await tx.variant.findMany({
			where: { workspaceId: workspace.id, deletedAt: null },
			select: { skuKey: true },
		});
		const usedSkuKeys = new Set(activeSkus.map((variant) => variant.skuKey));

		let attempt = 1;
		let nextSku = buildCopySku(source.sku, attempt);
		while (usedSkuKeys.has(nextSku.toLowerCase())) {
			attempt += 1;
			nextSku = buildCopySku(source.sku, attempt);
		}

		const maxPosition = await tx.variant.aggregate({
			where: { productId: source.productId },
			_max: { position: true },
		});

		return tx.variant.create({
			data: {
				productId: source.productId,
				workspaceId: workspace.id,
				variantTypeId: source.variantTypeId,
				name: source.name,
				sku: nextSku,
				skuKey: nextSku.toLowerCase(),
				position: (maxPosition._max.position ?? 0) + 1,
				sellingPrice: source.sellingPrice,
				shippingCharged: source.shippingCharged,
				mapPrice: source.mapPrice,
				cogs: source.cogs,
				prepAndLabel: source.prepAndLabel,
				channelInbound: source.channelInbound,
				shippingCost: source.shippingCost,
				inboundWarehouse: source.inboundWarehouse,
				otherCosts: source.otherCosts,
				imageAssetId: source.imageAssetId,
			},
			include: MARGIN_ROW_INCLUDE,
		});
	});

	return toMarginRowDto(created);
}
