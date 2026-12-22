import {
	type CreatePoItemInput,
	normalizeLookupName,
	type Paginated,
	type PoItemDto,
	type PoItemListQuery,
	type UpdatePoItemInput,
} from "@workspace/shared";
import type {
	PoItem,
	Prisma,
	PrismaClient,
} from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import {
	escapeLikePattern,
	resolveWorkspaceCatalogAccess,
} from "../catalog/catalog-lookup";

type PoItemWithBrand = PoItem & {
	brand: { id: string; name: string };
};

function toPoItemDto(row: PoItemWithBrand): PoItemDto {
	return {
		id: row.id,
		workspaceId: row.workspaceId,
		name: row.name,
		brandId: row.brandId,
		brandName: row.brand.name,
		sku: row.sku,
		itemCode: row.itemCode,
		cogsCents: row.cogsCents,
		msrpCents: row.msrpCents,
		packSize: row.packSize,
		createdById: row.createdById,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
	};
}

async function assertBrandInWorkspace(
	db: PrismaClient,
	workspaceId: string,
	brandId: string,
): Promise<void> {
	const brand = await db.brand.findFirst({
		where: { id: brandId, workspaceId },
		select: { id: true },
	});
	if (!brand) {
		throw new AppError(400, "Brand not found in workspace");
	}
}

async function assertUniqueActivePoItem(
	db: PrismaClient,
	workspaceId: string,
	itemCode: string,
	excludeId?: string,
): Promise<void> {
	const existing = await db.poItem.findFirst({
		where: {
			workspaceId,
			deletedAt: null,
			itemCode,
			...(excludeId ? { id: { not: excludeId } } : {}),
		},
		select: { id: true },
	});
	if (existing) {
		throw new AppError(409, "Item ID already exists", "CONFLICT", {
			field: "itemCode",
		});
	}
}

export async function listPoItems(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		query: PoItemListQuery;
	},
): Promise<Paginated<PoItemDto>> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:read",
	);

	const escapedSearch = params.query.search
		? escapeLikePattern(params.query.search)
		: undefined;

	const where: Prisma.PoItemWhereInput = {
		workspaceId: workspace.id,
		deletedAt: null,
		...(params.query.brandId ? { brandId: params.query.brandId } : {}),
		...(escapedSearch
			? {
					OR: [
						{ name: { contains: escapedSearch, mode: "insensitive" } },
						{ sku: { contains: escapedSearch, mode: "insensitive" } },
						{ itemCode: { contains: escapedSearch, mode: "insensitive" } },
						{
							brand: {
								name: { contains: escapedSearch, mode: "insensitive" },
							},
						},
					],
				}
			: {}),
	};

	const primaryOrderBy: Prisma.PoItemOrderByWithRelationInput =
		params.query.sortBy === "cogsCents"
			? { cogsCents: params.query.sortOrder }
			: params.query.sortBy === "createdAt"
				? { createdAt: params.query.sortOrder }
				: { name: params.query.sortOrder };

	const { page, pageSize } = params.query;
	const [rows, total] = await Promise.all([
		db.poItem.findMany({
			where,
			include: { brand: { select: { id: true, name: true } } },
			orderBy: [primaryOrderBy, { id: "asc" }],
			skip: (page - 1) * pageSize,
			take: pageSize,
		}),
		db.poItem.count({ where }),
	]);

	return {
		items: rows.map(toPoItemDto),
		page,
		pageSize,
		total,
	};
}

export async function getPoItem(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; id: string },
): Promise<PoItemDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:read",
	);

	const row = await db.poItem.findFirst({
		where: { id: params.id, workspaceId: workspace.id, deletedAt: null },
		include: { brand: { select: { id: true, name: true } } },
	});
	if (!row) {
		throw new AppError(404, "PO item not found");
	}
	return toPoItemDto(row);
}

export async function createPoItem(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; input: CreatePoItemInput },
): Promise<PoItemDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:write",
	);

	await Promise.all([
		assertBrandInWorkspace(db, workspace.id, params.input.brandId),
		assertUniqueActivePoItem(db, workspace.id, params.input.itemCode),
	]);

	const nameKey = normalizeLookupName(params.input.name).toLowerCase();
	const row = await db.poItem.create({
		data: {
			workspaceId: workspace.id,
			name: params.input.name,
			nameKey,
			brandId: params.input.brandId,
			sku: params.input.sku ?? null,
			itemCode: params.input.itemCode,
			cogsCents: params.input.cogsCents,
			msrpCents: params.input.msrpCents ?? null,
			packSize: params.input.packSize ?? null,
			createdById: params.userId,
		},
		include: { brand: { select: { id: true, name: true } } },
	});

	return toPoItemDto(row);
}

export async function updatePoItem(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		id: string;
		input: UpdatePoItemInput;
	},
): Promise<PoItemDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:write",
	);

	const existing = await db.poItem.findFirst({
		where: { id: params.id, workspaceId: workspace.id, deletedAt: null },
	});
	if (!existing) {
		throw new AppError(404, "PO item not found");
	}

	await Promise.all([
		params.input.brandId !== undefined
			? assertBrandInWorkspace(db, workspace.id, params.input.brandId)
			: Promise.resolve(),
		params.input.itemCode !== undefined
			? assertUniqueActivePoItem(
					db,
					workspace.id,
					params.input.itemCode,
					existing.id,
				)
			: Promise.resolve(),
	]);

	const nextName = params.input.name ?? existing.name;
	const row = await db.poItem.update({
		where: { id: existing.id },
		data: {
			...(params.input.name !== undefined
				? {
						name: nextName,
						nameKey: normalizeLookupName(nextName).toLowerCase(),
					}
				: {}),
			...(params.input.brandId !== undefined
				? { brandId: params.input.brandId }
				: {}),
			...(params.input.sku !== undefined ? { sku: params.input.sku } : {}),
			...(params.input.itemCode !== undefined
				? { itemCode: params.input.itemCode }
				: {}),
			...(params.input.cogsCents !== undefined
				? { cogsCents: params.input.cogsCents }
				: {}),
			...(params.input.msrpCents !== undefined
				? { msrpCents: params.input.msrpCents }
				: {}),
			...(params.input.packSize !== undefined
				? { packSize: params.input.packSize }
				: {}),
		},
		include: { brand: { select: { id: true, name: true } } },
	});

	return toPoItemDto(row);
}

export async function deletePoItem(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; id: string },
): Promise<{ id: string }> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:write",
	);

	const existing = await db.poItem.findFirst({
		where: { id: params.id, workspaceId: workspace.id, deletedAt: null },
		select: { id: true },
	});
	if (!existing) {
		throw new AppError(404, "PO item not found");
	}

	await db.poItem.update({
		where: { id: existing.id },
		data: { deletedAt: new Date() },
	});

	return { id: existing.id };
}
