import {
	type BulkDeleteProductsInput,
	type CreateProductInput,
	calculateVariantCosts,
	getStockStatuses,
	isFulfillmentAllowed,
	type Paginated,
	type ProductDetailDto,
	type ProductListItemDto,
	type ProductListQuery,
	type ProductVariantDto,
	type SkuListItemDto,
	type SkuListQuery,
	type StockStatus,
	type UpdateProductInput,
} from "@workspace/shared";
import type { Prisma, PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import type { ImageStorageRegistry } from "../../lib/storage/storage-registry";
import {
	escapeLikePattern,
	isUniqueViolation,
	resolveWorkspaceCatalogAccess,
} from "../catalog/catalog-lookup";
import {
	assertMediaAssetsBelongToWorkspace,
	toMediaAssetDto,
} from "../media/media.service";
import {
	createProductContentSanitizer,
	type ProductContentSanitizer,
} from "./product-content.sanitizer";

const MEDIA_ASSET_SELECT = {
	id: true,
	provider: true,
	storageKey: true,
	width: true,
	height: true,
	deletedAt: true,
} as const;

const PRODUCT_DETAIL_INCLUDE = {
	brand: { select: { id: true, name: true } },
	productCategory: { select: { id: true, name: true } },
	imageAsset: { select: MEDIA_ASSET_SELECT },
	variants: {
		where: { deletedAt: null },
		orderBy: { position: "asc" as const },
		include: {
			variantType: { select: { id: true, name: true } },
			imageAsset: { select: MEDIA_ASSET_SELECT },
		},
	},
	faqs: {
		orderBy: { position: "asc" as const },
		select: { id: true, question: true, answer: true },
	},
	content: true,
} satisfies Prisma.ProductInclude;

type ProductDetailRow = Prisma.ProductGetPayload<{
	include: typeof PRODUCT_DETAIL_INCLUDE;
}>;

type ProductListRow = Prisma.ProductGetPayload<{
	include: {
		brand: { select: { id: true; name: true } };
		imageAsset: { select: typeof MEDIA_ASSET_SELECT };
		variants: {
			where: { deletedAt: null };
			orderBy: { position: "asc" };
			select: { id: true; name: true; sku: true; sellingPrice: true };
		};
	};
}>;

async function getActiveWarehouseStockByProduct(
	db: PrismaClient,
	workspaceId: string,
): Promise<Map<string, number>> {
	const stockRows = await db.stock.findMany({
		where: {
			workspaceId,
			variant: {
				deletedAt: null,
				product: { deletedAt: null },
			},
			warehouse: {
				deletedAt: null,
				status: "ACTIVE",
			},
		},
		select: {
			quantity: true,
			variant: { select: { productId: true } },
		},
	});

	const totals = new Map<string, number>();
	for (const row of stockRows) {
		const productId = row.variant.productId;
		totals.set(productId, (totals.get(productId) ?? 0) + row.quantity);
	}
	return totals;
}

function buildStockStatusWhere(
	status: StockStatus | undefined,
	stockByProductId: ReadonlyMap<string, number>,
): Prisma.ProductWhereInput | null {
	if (!status) {
		return {};
	}

	if (status === "OUT_OF_STOCK") {
		const positiveProductIds: string[] = [];
		for (const [productId, total] of stockByProductId) {
			if (total > 0) {
				positiveProductIds.push(productId);
			}
		}
		return positiveProductIds.length > 0
			? { id: { notIn: positiveProductIds } }
			: {};
	}

	const matchingProductIds: string[] = [];
	for (const [productId, total] of stockByProductId) {
		if (getStockStatuses(total).includes(status)) {
			matchingProductIds.push(productId);
		}
	}
	return matchingProductIds.length > 0
		? { id: { in: matchingProductIds } }
		: null;
}

function toProductVariantDto(
	channel: ProductDetailRow["salesChannel"],
	variant: ProductDetailRow["variants"][number],
	registry: ImageStorageRegistry,
): ProductVariantDto {
	const calculated = calculateVariantCosts({
		channel,
		sellingPrice: variant.sellingPrice,
		shippingCharged: variant.shippingCharged,
		cogs: variant.cogs,
		prepAndLabel: variant.prepAndLabel,
		channelInbound: variant.channelInbound,
		shippingCost: variant.shippingCost,
		inboundWarehouse: variant.inboundWarehouse,
		otherCosts: variant.otherCosts,
	});

	return {
		id: variant.id,
		variantTypeId: variant.variantTypeId,
		variantType: variant.variantType,
		name: variant.name,
		sku: variant.sku,
		position: variant.position,
		sellingPrice: variant.sellingPrice,
		shippingCharged: variant.shippingCharged,
		mapPrice: variant.mapPrice,
		cogs: variant.cogs,
		prepAndLabel: variant.prepAndLabel,
		channelInbound: variant.channelInbound,
		shippingCost: variant.shippingCost,
		inboundWarehouse: variant.inboundWarehouse,
		otherCosts: variant.otherCosts,
		salesPrice: calculated.salesPrice,
		sellerFee: calculated.sellerFee,
		totalCosts: calculated.totalCosts,
		marginAmount: calculated.marginAmount,
		marginPercent: calculated.marginPercent,
		image: toMediaAssetDto(variant.imageAsset, registry),
		createdAt: variant.createdAt.toISOString(),
		updatedAt: variant.updatedAt.toISOString(),
	};
}

function toProductDetailDto(
	row: ProductDetailRow,
	registry: ImageStorageRegistry,
): ProductDetailDto {
	return {
		id: row.id,
		workspaceId: row.workspaceId,
		brandId: row.brandId,
		brand: row.brand,
		productCategoryId: row.productCategoryId,
		productCategory: row.productCategory,
		name: row.name,
		upc: row.upc,
		asin: row.asin,
		salesChannel: row.salesChannel,
		fulfillment: row.fulfillment,
		links: row.links,
		description: row.description,
		image: toMediaAssetDto(row.imageAsset, registry),
		variants: row.variants.map((v) =>
			toProductVariantDto(row.salesChannel, v, registry),
		),
		faqs: row.faqs,
		content: row.content
			? {
					title: row.content.title,
					subtitle: row.content.subtitle,
					about: row.content.about,
					description: row.content.description,
					aplusContent: row.content.aplusContent,
					keywords: row.content.keywords,
				}
			: {
					title: null,
					subtitle: null,
					about: null,
					description: null,
					aplusContent: null,
					keywords: [],
				},
		createdById: row.createdById,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
	};
}

function toProductListItemDto(
	row: ProductListRow,
	totalStock: number,
	registry: ImageStorageRegistry,
): ProductListItemDto {
	const minSellingPrice =
		row.variants.length > 0
			? Math.min(...row.variants.map((v) => v.sellingPrice))
			: 0;

	return {
		id: row.id,
		name: row.name,
		asin: row.asin,
		image: toMediaAssetDto(row.imageAsset, registry)?.thumbnailUrl ?? null,
		brand: row.brand,
		salesChannel: row.salesChannel,
		fulfillment: row.fulfillment,
		minSellingPrice,
		variantCount: row.variants.length,
		variants: row.variants,
		totalStock,
		createdAt: row.createdAt.toISOString(),
	};
}

async function assertLookupsBelongToWorkspace(
	db: PrismaClient | Prisma.TransactionClient,
	workspaceId: string,
	checks: {
		brandId?: string;
		productCategoryId?: string;
		variantTypeIds?: string[];
	},
): Promise<void> {
	if (checks.brandId !== undefined) {
		const brand = await db.brand.findFirst({
			where: { id: checks.brandId, workspaceId },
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

	if (checks.productCategoryId !== undefined) {
		const category = await db.productCategory.findFirst({
			where: { id: checks.productCategoryId, workspaceId },
			select: { id: true },
		});
		if (!category) {
			throw new AppError(
				400,
				"Product category does not belong to this workspace",
				"VALIDATION_ERROR",
				{ field: "productCategoryId" },
			);
		}
	}

	if (checks.variantTypeIds && checks.variantTypeIds.length > 0) {
		const uniqueIds = [...new Set(checks.variantTypeIds)];
		const found = await db.variantType.findMany({
			where: { id: { in: uniqueIds }, workspaceId },
			select: { id: true },
		});
		if (found.length !== uniqueIds.length) {
			throw new AppError(
				400,
				"Variant type does not belong to this workspace",
				"VALIDATION_ERROR",
				{ field: "variantTypeId" },
			);
		}
	}
}

async function throwConflictForActiveSku(
	db: PrismaClient,
	workspaceId: string,
	skus: readonly string[],
): Promise<never> {
	const skuKeys = skus.map((s) => s.toLowerCase());
	const existing = await db.variant.findFirst({
		where: {
			workspaceId,
			skuKey: { in: skuKeys },
			deletedAt: null,
		},
		select: { sku: true },
	});

	throw new AppError(409, "SKU already exists", "CONFLICT", {
		field: "sku",
		sku: existing?.sku ?? skus[0],
	});
}

function buildCopySku(baseSku: string, attempt: number): string {
	const suffix = attempt === 1 ? "-COPY" : `-COPY-${attempt}`;
	const maxBaseLen = 64 - suffix.length;
	return `${baseSku.slice(0, maxBaseLen)}${suffix}`;
}

export async function listProducts(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		query: ProductListQuery;
		storageRegistry: ImageStorageRegistry;
	},
): Promise<Paginated<ProductListItemDto>> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:read",
	);

	const {
		page,
		pageSize,
		search,
		status,
		brandId,
		sku,
		fulfillment,
		sortBy,
		sortDir,
	} = params.query;

	const stockByProductId = await getActiveWarehouseStockByProduct(
		db,
		workspace.id,
	);
	const stockWhere = buildStockStatusWhere(status, stockByProductId);
	if (stockWhere === null) {
		return { items: [], page, pageSize, total: 0 };
	}

	const escapedSearch = search ? escapeLikePattern(search) : undefined;

	const where: Prisma.ProductWhereInput = {
		workspaceId: workspace.id,
		deletedAt: null,
		...stockWhere,
		...(brandId ? { brandId } : {}),
		...(fulfillment ? { fulfillment } : {}),
		...(sku
			? {
					variants: {
						some: {
							skuKey: sku.toLowerCase(),
							deletedAt: null,
						},
					},
				}
			: {}),
		...(escapedSearch
			? {
					OR: [
						{ name: { contains: escapedSearch, mode: "insensitive" } },
						{ asin: { contains: escapedSearch, mode: "insensitive" } },
						{ upc: { contains: escapedSearch, mode: "insensitive" } },
						{
							brand: {
								name: { contains: escapedSearch, mode: "insensitive" },
							},
						},
						{
							variants: {
								some: {
									workspaceId: workspace.id,
									deletedAt: null,
									sku: { contains: escapedSearch, mode: "insensitive" },
								},
							},
						},
					],
				}
			: {}),
	};

	const primaryOrderBy: Prisma.ProductOrderByWithRelationInput =
		sortBy === "name" ? { name: sortDir } : { createdAt: sortDir };

	const [rows, total] = await Promise.all([
		db.product.findMany({
			where,
			orderBy: [primaryOrderBy, { id: "asc" }],
			skip: (page - 1) * pageSize,
			take: pageSize,
			include: {
				brand: { select: { id: true, name: true } },
				imageAsset: { select: MEDIA_ASSET_SELECT },
				variants: {
					where: { deletedAt: null },
					orderBy: { position: "asc" },
					select: { id: true, name: true, sku: true, sellingPrice: true },
				},
			},
		}),
		db.product.count({ where }),
	]);

	return {
		items: rows.map((row) =>
			toProductListItemDto(
				row,
				stockByProductId.get(row.id) ?? 0,
				params.storageRegistry,
			),
		),
		page,
		pageSize,
		total,
	};
}

export async function listProductSkus(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		query: SkuListQuery;
	},
): Promise<SkuListItemDto[]> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:read",
	);

	const escapedSearch = params.query.search
		? escapeLikePattern(params.query.search)
		: undefined;

	return db.variant.findMany({
		where: {
			workspaceId: workspace.id,
			deletedAt: null,
			product: { deletedAt: null },
			...(escapedSearch
				? { sku: { contains: escapedSearch, mode: "insensitive" } }
				: {}),
		},
		orderBy: { sku: "asc" },
		take: params.query.limit,
		select: { sku: true },
	});
}

export async function getProduct(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		id: string;
		storageRegistry: ImageStorageRegistry;
	},
): Promise<ProductDetailDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:read",
	);

	const row = await db.product.findFirst({
		where: {
			id: params.id,
			workspaceId: workspace.id,
			deletedAt: null,
		},
		include: PRODUCT_DETAIL_INCLUDE,
	});

	if (!row) {
		throw new AppError(404, "Product not found");
	}

	return toProductDetailDto(row, params.storageRegistry);
}

export async function createProduct(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		input: CreateProductInput;
		storageRegistry: ImageStorageRegistry;
		contentSanitizer?: ProductContentSanitizer;
	},
): Promise<ProductDetailDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:write",
	);

	await assertLookupsBelongToWorkspace(db, workspace.id, {
		brandId: params.input.brandId,
		productCategoryId: params.input.productCategoryId,
		variantTypeIds: params.input.variants.map((v) => v.variantTypeId),
	});

	await assertMediaAssetsBelongToWorkspace(db, workspace.id, {
		productImageAssetId: params.input.imageAssetId,
		variantImageAssetIds: params.input.variants.map((v) => v.imageAssetId),
	});

	try {
		const created = await db.$transaction(async (tx) => {
			const product = await tx.product.create({
				data: {
					workspaceId: workspace.id,
					brandId: params.input.brandId,
					productCategoryId: params.input.productCategoryId,
					name: params.input.name,
					upc: params.input.upc,
					asin: params.input.asin ?? null,
					salesChannel: params.input.salesChannel,
					fulfillment: params.input.fulfillment,
					links: params.input.links,
					description: params.input.description ?? null,
					imageAssetId: params.input.imageAssetId ?? null,
					createdById: params.userId,
				},
			});

			await tx.variant.createMany({
				data: params.input.variants.map((v, index) => ({
					productId: product.id,
					workspaceId: workspace.id,
					variantTypeId: v.variantTypeId,
					name: v.name,
					sku: v.sku,
					skuKey: v.sku.toLowerCase(),
					position: index,
					sellingPrice: v.sellingPrice,
					shippingCharged: v.shippingCharged,
					mapPrice: v.mapPrice ?? null,
					cogs: v.cogs,
					prepAndLabel: v.prepAndLabel,
					channelInbound: v.channelInbound,
					shippingCost: v.shippingCost,
					inboundWarehouse: v.inboundWarehouse,
					otherCosts: v.otherCosts,
					imageAssetId: v.imageAssetId ?? null,
				})),
			});

			if (params.input.faqs.length > 0) {
				await tx.productFaq.createMany({
					data: params.input.faqs.map((faq, index) => ({
						productId: product.id,
						question: faq.question,
						answer: faq.answer,
						position: index,
					})),
				});
			}

			if (params.input.content !== undefined) {
				const sanitizer =
					params.contentSanitizer ?? createProductContentSanitizer();
				const sanitizedContent = sanitizer.sanitizeAndValidate(
					params.input.content,
				);
				await tx.productContent.create({
					data: {
						productId: product.id,
						...sanitizedContent,
					},
				});
			}

			return tx.product.findUniqueOrThrow({
				where: { id: product.id },
				include: PRODUCT_DETAIL_INCLUDE,
			});
		});

		return toProductDetailDto(created, params.storageRegistry);
	} catch (err) {
		if (isUniqueViolation(err)) {
			return throwConflictForActiveSku(
				db,
				workspace.id,
				params.input.variants.map((v) => v.sku),
			);
		}
		throw err;
	}
}

export async function updateProduct(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		id: string;
		input: UpdateProductInput;
		storageRegistry: ImageStorageRegistry;
		contentSanitizer?: ProductContentSanitizer;
	},
): Promise<ProductDetailDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:write",
	);

	await assertLookupsBelongToWorkspace(db, workspace.id, {
		brandId: params.input.brandId,
		productCategoryId: params.input.productCategoryId,
		variantTypeIds: params.input.variants?.map((v) => v.variantTypeId),
	});

	await assertMediaAssetsBelongToWorkspace(db, workspace.id, {
		productImageAssetId: params.input.imageAssetId,
		variantImageAssetIds: params.input.variants?.map((v) => v.imageAssetId),
	});

	try {
		const updated = await db.$transaction(async (tx) => {
			// Lock the active product row so concurrent edits cannot interleave.
			await tx.$queryRaw`SELECT id FROM "product" WHERE id = ${params.id}::uuid AND "workspaceId" = ${workspace.id}::uuid AND "deletedAt" IS NULL FOR UPDATE`;

			const existing = await tx.product.findFirst({
				where: {
					id: params.id,
					workspaceId: workspace.id,
					deletedAt: null,
				},
				select: {
					id: true,
					salesChannel: true,
					fulfillment: true,
				},
			});

			if (!existing) {
				throw new AppError(404, "Product not found");
			}

			const nextChannel = params.input.salesChannel ?? existing.salesChannel;
			const nextFulfillment = params.input.fulfillment ?? existing.fulfillment;
			if (!isFulfillmentAllowed(nextChannel, nextFulfillment)) {
				throw new AppError(
					400,
					`Fulfillment ${nextFulfillment} is not allowed for channel ${nextChannel}`,
					"VALIDATION_ERROR",
					{ field: "fulfillment" },
				);
			}

			if (params.input.variants !== undefined) {
				const activeVariants = await tx.variant.findMany({
					where: { productId: existing.id, deletedAt: null },
					select: { id: true },
				});
				const activeIds = new Set(activeVariants.map((v) => v.id));

				const incomingIds = new Set<string>();
				for (const item of params.input.variants) {
					if (item.id !== undefined) {
						if (!activeIds.has(item.id)) {
							throw new AppError(
								400,
								"Variant does not belong to this product",
								"VALIDATION_ERROR",
								{ field: "variants" },
							);
						}
						incomingIds.add(item.id);
					}
				}

				const toDeleteIds = activeVariants
					.map((v) => v.id)
					.filter((id) => !incomingIds.has(id));

				if (toDeleteIds.length > 0) {
					// TODO(PHASE-5): Reject deleting a variant that has stock.
					await tx.variant.updateMany({
						where: { id: { in: toDeleteIds } },
						data: { deletedAt: new Date() },
					});
				}

				for (let index = 0; index < params.input.variants.length; index++) {
					const v = params.input.variants[index];
					if (!v) continue;

					if (v.id !== undefined) {
						await tx.variant.update({
							where: { id: v.id },
							data: {
								variantTypeId: v.variantTypeId,
								name: v.name,
								sku: v.sku,
								skuKey: v.sku.toLowerCase(),
								position: index,
								sellingPrice: v.sellingPrice,
								shippingCharged: v.shippingCharged,
								mapPrice: v.mapPrice ?? null,
								cogs: v.cogs,
								prepAndLabel: v.prepAndLabel,
								channelInbound: v.channelInbound,
								shippingCost: v.shippingCost,
								inboundWarehouse: v.inboundWarehouse,
								otherCosts: v.otherCosts,
								...(v.imageAssetId !== undefined
									? { imageAssetId: v.imageAssetId }
									: {}),
							},
						});
					} else {
						await tx.variant.create({
							data: {
								productId: existing.id,
								workspaceId: workspace.id,
								variantTypeId: v.variantTypeId,
								name: v.name,
								sku: v.sku,
								skuKey: v.sku.toLowerCase(),
								position: index,
								sellingPrice: v.sellingPrice,
								shippingCharged: v.shippingCharged,
								mapPrice: v.mapPrice ?? null,
								cogs: v.cogs,
								prepAndLabel: v.prepAndLabel,
								channelInbound: v.channelInbound,
								shippingCost: v.shippingCost,
								inboundWarehouse: v.inboundWarehouse,
								otherCosts: v.otherCosts,
								imageAssetId: v.imageAssetId ?? null,
							},
						});
					}
				}
			}

			const productData: Prisma.ProductUncheckedUpdateInput = {
				...(params.input.name !== undefined ? { name: params.input.name } : {}),
				...(params.input.brandId !== undefined
					? { brandId: params.input.brandId }
					: {}),
				...(params.input.productCategoryId !== undefined
					? { productCategoryId: params.input.productCategoryId }
					: {}),
				...(params.input.upc !== undefined ? { upc: params.input.upc } : {}),
				...(params.input.asin !== undefined ? { asin: params.input.asin } : {}),
				...(params.input.salesChannel !== undefined
					? { salesChannel: params.input.salesChannel }
					: {}),
				...(params.input.fulfillment !== undefined
					? { fulfillment: params.input.fulfillment }
					: {}),
				...(params.input.links !== undefined
					? { links: params.input.links }
					: {}),
				...(params.input.description !== undefined
					? { description: params.input.description }
					: {}),
				...(params.input.imageAssetId !== undefined
					? { imageAssetId: params.input.imageAssetId }
					: {}),
			};

			if (Object.keys(productData).length > 0) {
				await tx.product.update({
					where: { id: existing.id },
					data: productData,
				});
			}

			if (params.input.faqs !== undefined) {
				await tx.productFaq.deleteMany({
					where: { productId: existing.id },
				});
				if (params.input.faqs.length > 0) {
					await tx.productFaq.createMany({
						data: params.input.faqs.map((faq, index) => ({
							productId: existing.id,
							question: faq.question,
							answer: faq.answer,
							position: index,
						})),
					});
				}
			}

			if (params.input.content !== undefined) {
				const sanitizer =
					params.contentSanitizer ?? createProductContentSanitizer();
				const sanitizedContent = sanitizer.sanitizeAndValidate(
					params.input.content,
				);
				await tx.productContent.upsert({
					where: { productId: existing.id },
					create: {
						productId: existing.id,
						...sanitizedContent,
					},
					update: sanitizedContent,
				});
			}

			return tx.product.findUniqueOrThrow({
				where: { id: existing.id },
				include: PRODUCT_DETAIL_INCLUDE,
			});
		});

		return toProductDetailDto(updated, params.storageRegistry);
	} catch (err) {
		if (isUniqueViolation(err)) {
			return throwConflictForActiveSku(
				db,
				workspace.id,
				params.input.variants?.map((v) => v.sku) ?? [],
			);
		}
		throw err;
	}
}

export async function deleteProduct(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; id: string },
): Promise<{ id: string }> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:write",
	);

	return db.$transaction(async (tx) => {
		const existing = await tx.product.findFirst({
			where: {
				id: params.id,
				workspaceId: workspace.id,
				deletedAt: null,
			},
			select: { id: true },
		});

		if (!existing) {
			throw new AppError(404, "Product not found");
		}

		// TODO(PHASE-5): Reject deletion if any variant has stock.
		const now = new Date();
		await tx.product.update({
			where: { id: existing.id },
			data: { deletedAt: now },
		});
		await tx.variant.updateMany({
			where: { productId: existing.id, deletedAt: null },
			data: { deletedAt: now },
		});

		return { id: existing.id };
	});
}

export async function bulkDeleteProducts(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		input: BulkDeleteProductsInput;
	},
): Promise<{ deletedCount: number }> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:write",
	);

	return db.$transaction(async (tx) => {
		// TODO(PHASE-5): Reject deletion if any variant has stock.
		const now = new Date();
		const deletedProducts = await tx.product.updateMany({
			where: {
				id: { in: params.input.productIds },
				workspaceId: workspace.id,
				deletedAt: null,
			},
			data: { deletedAt: now },
		});

		if (deletedProducts.count === 0) {
			throw new AppError(404, "No matching products found");
		}

		await tx.variant.updateMany({
			where: {
				productId: { in: params.input.productIds },
				workspaceId: workspace.id,
				deletedAt: null,
			},
			data: { deletedAt: now },
		});

		return { deletedCount: deletedProducts.count };
	});
}

export async function copyProduct(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		id: string;
		storageRegistry: ImageStorageRegistry;
	},
): Promise<ProductDetailDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:write",
	);

	const source = await db.product.findFirst({
		where: {
			id: params.id,
			workspaceId: workspace.id,
			deletedAt: null,
		},
		include: {
			variants: {
				where: { deletedAt: null },
				orderBy: { position: "asc" },
			},
			faqs: {
				orderBy: { position: "asc" },
			},
			content: true,
		},
	});

	if (!source) {
		throw new AppError(404, "Product not found");
	}

	const copySuffix = " (Copy)";
	const copyName = `${source.name.slice(0, 200 - copySuffix.length)}${copySuffix}`;

	const copied = await db.$transaction(async (tx) => {
		const activeVariants = await tx.variant.findMany({
			where: { workspaceId: workspace.id, deletedAt: null },
			select: { skuKey: true },
		});
		const usedSkuKeys = new Set(activeVariants.map((v) => v.skuKey));

		const product = await tx.product.create({
			data: {
				workspaceId: workspace.id,
				brandId: source.brandId,
				productCategoryId: source.productCategoryId,
				name: copyName,
				upc: source.upc,
				asin: source.asin,
				salesChannel: source.salesChannel,
				fulfillment: source.fulfillment,
				links: source.links,
				description: source.description,
				imageAssetId: source.imageAssetId,
				createdById: params.userId,
			},
		});

		await tx.variant.createMany({
			data: source.variants.map((v, index) => {
				let attempt = 1;
				let nextSku = buildCopySku(v.sku, attempt);
				while (usedSkuKeys.has(nextSku.toLowerCase())) {
					attempt++;
					nextSku = buildCopySku(v.sku, attempt);
				}
				usedSkuKeys.add(nextSku.toLowerCase());

				return {
					productId: product.id,
					workspaceId: workspace.id,
					variantTypeId: v.variantTypeId,
					name: v.name,
					sku: nextSku,
					skuKey: nextSku.toLowerCase(),
					position: index,
					sellingPrice: v.sellingPrice,
					shippingCharged: v.shippingCharged,
					mapPrice: v.mapPrice,
					cogs: v.cogs,
					prepAndLabel: v.prepAndLabel,
					channelInbound: v.channelInbound,
					shippingCost: v.shippingCost,
					inboundWarehouse: v.inboundWarehouse,
					otherCosts: v.otherCosts,
					imageAssetId: v.imageAssetId,
				};
			}),
		});

		if (source.faqs.length > 0) {
			await tx.productFaq.createMany({
				data: source.faqs.map((faq, index) => ({
					productId: product.id,
					question: faq.question,
					answer: faq.answer,
					position: index,
				})),
			});
		}

		if (source.content) {
			await tx.productContent.create({
				data: {
					productId: product.id,
					title: source.content.title,
					subtitle: source.content.subtitle,
					about: source.content.about,
					description: source.content.description,
					aplusContent: source.content.aplusContent,
					keywords: source.content.keywords,
				},
			});
		}

		return tx.product.findUniqueOrThrow({
			where: { id: product.id },
			include: PRODUCT_DETAIL_INCLUDE,
		});
	});

	return toProductDetailDto(copied, params.storageRegistry);
}
