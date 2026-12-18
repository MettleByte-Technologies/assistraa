import {
	type BulkDeleteInventoryInput,
	type BulkUpdateInventoryInput,
	buildInventoryCsv,
	calculateInventoryValue,
	type InventoryFilterQuery,
	type InventoryListQuery,
	type InventoryListResponse,
	type InventoryRowDto,
	type InventoryWarehouseDto,
	sumStock,
	type UpdateInventoryInput,
	zeroFilledStockMap,
} from "@workspace/shared";
import type { Prisma, PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import {
	escapeLikePattern,
	resolveWorkspaceCatalogAccess,
} from "../catalog/catalog-lookup";

const INVENTORY_ROW_INCLUDE = {
	product: {
		select: {
			name: true,
			asin: true,
			fulfillment: true,
			brand: { select: { name: true } },
		},
	},
	variantType: { select: { name: true } },
	stocks: { select: { warehouseId: true, quantity: true } },
} satisfies Prisma.VariantInclude;

type InventoryRowRecord = Prisma.VariantGetPayload<{
	include: typeof INVENTORY_ROW_INCLUDE;
}>;

function toInventoryRowDto(
	row: InventoryRowRecord,
	warehouseIds: readonly string[],
): InventoryRowDto {
	const salesPrice = row.sellingPrice + row.shippingCharged;
	const stocks = zeroFilledStockMap(warehouseIds, row.stocks);
	const totalStock = sumStock(stocks);

	return {
		variantId: row.id,
		brandName: row.product.brand.name,
		sku: row.sku,
		asin: row.product.asin,
		productName: row.product.name,
		variantName: row.name,
		variantTypeName: row.variantType.name,
		fulfillment: row.product.fulfillment,
		salesPrice,
		stocks,
		totalStock,
		value: calculateInventoryValue(salesPrice, totalStock),
	};
}

/** Every non-deleted warehouse (ACTIVE and INACTIVE) becomes a table column. */
async function listWorkspaceWarehouses(
	db: PrismaClient | Prisma.TransactionClient,
	workspaceId: string,
): Promise<InventoryWarehouseDto[]> {
	return db.warehouse.findMany({
		where: { workspaceId, deletedAt: null },
		orderBy: [{ name: "asc" }, { id: "asc" }],
		select: { id: true, name: true },
	});
}

function buildInventoryWhere(
	workspaceId: string,
	query: InventoryFilterQuery,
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
	};
}

function buildInventoryOrderBy(
	query: InventoryFilterQuery,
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

async function findInventoryVariant(
	db: PrismaClient,
	workspaceId: string,
	variantId: string,
): Promise<InventoryRowRecord> {
	const row = await db.variant.findFirst({
		where: {
			id: variantId,
			workspaceId,
			deletedAt: null,
			product: { deletedAt: null },
		},
		include: INVENTORY_ROW_INCLUDE,
	});

	if (!row) {
		throw new AppError(404, "Variant not found");
	}

	return row;
}

export async function listInventoryRows(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; query: InventoryListQuery },
): Promise<InventoryListResponse> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:read",
	);

	const warehouses = await listWorkspaceWarehouses(db, workspace.id);
	const warehouseIds = warehouses.map((warehouse) => warehouse.id);

	const { page, pageSize } = params.query;
	const where = buildInventoryWhere(workspace.id, params.query);

	const [rows, total] = await Promise.all([
		db.variant.findMany({
			where,
			orderBy: buildInventoryOrderBy(params.query),
			skip: (page - 1) * pageSize,
			take: pageSize,
			include: INVENTORY_ROW_INCLUDE,
		}),
		db.variant.count({ where }),
	]);

	return {
		items: rows.map((row) => toInventoryRowDto(row, warehouseIds)),
		page,
		pageSize,
		total,
		warehouses,
	};
}

export async function exportInventoryCsv(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; query: InventoryFilterQuery },
): Promise<string> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:read",
	);

	const warehouses = await listWorkspaceWarehouses(db, workspace.id);
	const warehouseIds = warehouses.map((warehouse) => warehouse.id);

	const rows = await db.variant.findMany({
		where: buildInventoryWhere(workspace.id, params.query),
		orderBy: buildInventoryOrderBy(params.query),
		include: INVENTORY_ROW_INCLUDE,
	});

	return buildInventoryCsv(
		rows.map((row) => toInventoryRowDto(row, warehouseIds)),
		warehouses,
	);
}

interface InventoryEditTarget {
	id: string;
	productId: string;
}

async function applyInventoryEdits(
	tx: Prisma.TransactionClient,
	workspaceId: string,
	targets: readonly InventoryEditTarget[],
	input: UpdateInventoryInput | BulkUpdateInventoryInput,
): Promise<void> {
	const variantIds = targets.map((target) => target.id);

	if (input.stocks && input.stocks.length > 0) {
		const warehouseIds = input.stocks.map((entry) => entry.warehouseId);
		const warehouses = await tx.warehouse.findMany({
			where: { id: { in: warehouseIds }, workspaceId, deletedAt: null },
			select: { id: true },
		});
		if (warehouses.length !== warehouseIds.length) {
			throw new AppError(404, "Warehouse not found");
		}

		for (const entry of input.stocks) {
			await tx.stock.createMany({
				data: variantIds.map((variantId) => ({
					workspaceId,
					variantId,
					warehouseId: entry.warehouseId,
					quantity: entry.quantity,
				})),
				skipDuplicates: true,
			});
			await tx.stock.updateMany({
				where: {
					variantId: { in: variantIds },
					warehouseId: entry.warehouseId,
				},
				data: { quantity: entry.quantity },
			});
		}
	}

	if (input.fulfillment !== undefined) {
		const productIds = [...new Set(targets.map((target) => target.productId))];
		await tx.product.updateMany({
			where: { id: { in: productIds }, workspaceId, deletedAt: null },
			data: { fulfillment: input.fulfillment },
		});
	}
}

export async function updateInventoryStock(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		variantId: string;
		input: UpdateInventoryInput;
	},
): Promise<InventoryRowDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:write",
	);

	const existing = await findInventoryVariant(
		db,
		workspace.id,
		params.variantId,
	);

	await db.$transaction((tx) =>
		applyInventoryEdits(tx, workspace.id, [existing], params.input),
	);

	const updated = await findInventoryVariant(
		db,
		workspace.id,
		params.variantId,
	);
	const warehouses = await listWorkspaceWarehouses(db, workspace.id);

	return toInventoryRowDto(
		updated,
		warehouses.map((warehouse) => warehouse.id),
	);
}

export async function bulkUpdateInventory(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		input: BulkUpdateInventoryInput;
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

	await db.$transaction((tx) =>
		applyInventoryEdits(tx, workspace.id, variants, params.input),
	);

	return {
		updatedVariants: variants.length,
		updatedProducts:
			params.input.fulfillment !== undefined
				? new Set(variants.map((variant) => variant.productId)).size
				: 0,
	};
}

export async function bulkDeleteInventory(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		input: BulkDeleteInventoryInput;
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
