import {
	type CreateSupplierInput,
	normalizeLookupName,
	type Paginated,
	poCountrySchema,
	type SupplierDto,
	type SupplierListQuery,
	type UpdateSupplierInput,
} from "@workspace/shared";
import type {
	Prisma,
	PrismaClient,
	Supplier,
} from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import {
	escapeLikePattern,
	resolveWorkspaceCatalogAccess,
} from "../catalog/catalog-lookup";

type SupplierWithWarehouse = Supplier & {
	defaultWarehouse?: { id: string; name: string } | null;
};

function toSupplierDto(row: SupplierWithWarehouse): SupplierDto {
	return {
		id: row.id,
		workspaceId: row.workspaceId,
		name: row.name,
		code: row.code,
		email: row.email,
		taxId: row.taxId,
		phone: row.phone,
		website: row.website,
		city: row.city,
		zipCode: row.zipCode,
		country: poCountrySchema.catch("US").parse(row.country),
		state: row.state,
		fullAddress: row.fullAddress,
		currency: row.currency,
		paymentTerms: row.paymentTerms,
		defaultPaymentMethod: row.defaultPaymentMethod,
		leadTimeDays: row.leadTimeDays,
		minOrderAmountCents: row.minOrderAmountCents,
		preferredDeliveryType: row.preferredDeliveryType,
		defaultWarehouseId: row.defaultWarehouseId,
		defaultWarehouseName: row.defaultWarehouse?.name ?? null,
		internalNotes: row.internalNotes,
		isActive: row.isActive,
		createdById: row.createdById,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
	};
}

async function assertUniqueActiveSupplier(
	db: PrismaClient,
	workspaceId: string,
	nameKey: string,
	code: string,
	excludeId?: string,
): Promise<void> {
	const existing = await db.supplier.findFirst({
		where: {
			workspaceId,
			deletedAt: null,
			...(excludeId ? { id: { not: excludeId } } : {}),
			OR: [{ nameKey }, { code }],
		},
		select: { id: true, nameKey: true, code: true },
	});

	if (!existing) return;

	if (existing.code === code) {
		throw new AppError(409, "Supplier code already exists", "CONFLICT", {
			field: "code",
		});
	}
	throw new AppError(409, "Supplier name already exists", "CONFLICT", {
		field: "name",
	});
}

async function assertWarehouseInWorkspace(
	db: PrismaClient,
	workspaceId: string,
	warehouseId: string | null | undefined,
): Promise<void> {
	if (!warehouseId) return;
	const warehouse = await db.warehouse.findFirst({
		where: { id: warehouseId, workspaceId, deletedAt: null },
		select: { id: true },
	});
	if (!warehouse) {
		throw new AppError(400, "Default warehouse not found in workspace");
	}
}

export async function listSuppliers(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		query: SupplierListQuery;
	},
): Promise<Paginated<SupplierDto>> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:read",
	);

	const escapedSearch = params.query.search
		? escapeLikePattern(params.query.search)
		: undefined;

	const where: Prisma.SupplierWhereInput = {
		workspaceId: workspace.id,
		deletedAt: null,
		...(params.query.status
			? { isActive: params.query.status === "ACTIVE" }
			: {}),
		...(escapedSearch
			? {
					OR: [
						{ name: { contains: escapedSearch, mode: "insensitive" } },
						{ code: { contains: escapedSearch, mode: "insensitive" } },
						{ email: { contains: escapedSearch, mode: "insensitive" } },
						{ city: { contains: escapedSearch, mode: "insensitive" } },
						{ state: { contains: escapedSearch, mode: "insensitive" } },
					],
				}
			: {}),
	};

	const primaryOrderBy: Prisma.SupplierOrderByWithRelationInput =
		params.query.sortBy === "createdAt"
			? { createdAt: params.query.sortOrder }
			: { name: params.query.sortOrder };

	const { page, pageSize } = params.query;
	const [rows, total] = await Promise.all([
		db.supplier.findMany({
			where,
			include: { defaultWarehouse: { select: { id: true, name: true } } },
			orderBy: [primaryOrderBy, { id: "asc" }],
			skip: (page - 1) * pageSize,
			take: pageSize,
		}),
		db.supplier.count({ where }),
	]);

	return {
		items: rows.map(toSupplierDto),
		page,
		pageSize,
		total,
	};
}

export async function getSupplier(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; id: string },
): Promise<SupplierDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:read",
	);

	const row = await db.supplier.findFirst({
		where: { id: params.id, workspaceId: workspace.id, deletedAt: null },
		include: { defaultWarehouse: { select: { id: true, name: true } } },
	});

	if (!row) {
		throw new AppError(404, "Supplier not found");
	}
	return toSupplierDto(row);
}

export async function createSupplier(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; input: CreateSupplierInput },
): Promise<SupplierDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:write",
	);

	const nameKey = normalizeLookupName(params.input.name).toLowerCase();
	await Promise.all([
		assertUniqueActiveSupplier(db, workspace.id, nameKey, params.input.code),
		assertWarehouseInWorkspace(
			db,
			workspace.id,
			params.input.defaultWarehouseId,
		),
	]);

	const row = await db.supplier.create({
		data: {
			workspaceId: workspace.id,
			name: params.input.name,
			nameKey,
			code: params.input.code,
			email: params.input.email,
			taxId: params.input.taxId ?? null,
			phone: params.input.phone,
			website: params.input.website ?? null,
			city: params.input.city ?? null,
			zipCode: params.input.zipCode ?? null,
			country: params.input.country,
			state: params.input.state ?? null,
			fullAddress: params.input.fullAddress ?? null,
			currency: params.input.currency,
			paymentTerms: params.input.paymentTerms ?? null,
			defaultPaymentMethod: params.input.defaultPaymentMethod ?? null,
			leadTimeDays: params.input.leadTimeDays ?? null,
			minOrderAmountCents: params.input.minOrderAmountCents ?? null,
			preferredDeliveryType: params.input.preferredDeliveryType ?? null,
			defaultWarehouseId: params.input.defaultWarehouseId ?? null,
			internalNotes: params.input.internalNotes ?? null,
			isActive: params.input.isActive,
			createdById: params.userId,
		},
		include: { defaultWarehouse: { select: { id: true, name: true } } },
	});

	return toSupplierDto(row);
}

export async function updateSupplier(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		id: string;
		input: UpdateSupplierInput;
	},
): Promise<SupplierDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:write",
	);

	const existing = await db.supplier.findFirst({
		where: { id: params.id, workspaceId: workspace.id, deletedAt: null },
	});
	if (!existing) {
		throw new AppError(404, "Supplier not found");
	}

	const nextName = params.input.name ?? existing.name;
	const nextNameKey = normalizeLookupName(nextName).toLowerCase();
	const nextCode = params.input.code ?? existing.code;

	await Promise.all([
		assertUniqueActiveSupplier(
			db,
			workspace.id,
			nextNameKey,
			nextCode,
			existing.id,
		),
		params.input.defaultWarehouseId !== undefined
			? assertWarehouseInWorkspace(
					db,
					workspace.id,
					params.input.defaultWarehouseId,
				)
			: Promise.resolve(),
	]);

	const row = await db.supplier.update({
		where: { id: existing.id },
		data: {
			...(params.input.name !== undefined
				? { name: nextName, nameKey: nextNameKey }
				: {}),
			...(params.input.code !== undefined ? { code: params.input.code } : {}),
			...(params.input.email !== undefined
				? { email: params.input.email }
				: {}),
			...(params.input.taxId !== undefined
				? { taxId: params.input.taxId }
				: {}),
			...(params.input.phone !== undefined
				? { phone: params.input.phone }
				: {}),
			...(params.input.website !== undefined
				? { website: params.input.website }
				: {}),
			...(params.input.city !== undefined ? { city: params.input.city } : {}),
			...(params.input.zipCode !== undefined
				? { zipCode: params.input.zipCode }
				: {}),
			...(params.input.country !== undefined
				? { country: params.input.country }
				: {}),
			...(params.input.state !== undefined
				? { state: params.input.state }
				: {}),
			...(params.input.fullAddress !== undefined
				? { fullAddress: params.input.fullAddress }
				: {}),
			...(params.input.currency !== undefined
				? { currency: params.input.currency }
				: {}),
			...(params.input.paymentTerms !== undefined
				? { paymentTerms: params.input.paymentTerms }
				: {}),
			...(params.input.defaultPaymentMethod !== undefined
				? { defaultPaymentMethod: params.input.defaultPaymentMethod }
				: {}),
			...(params.input.leadTimeDays !== undefined
				? { leadTimeDays: params.input.leadTimeDays }
				: {}),
			...(params.input.minOrderAmountCents !== undefined
				? { minOrderAmountCents: params.input.minOrderAmountCents }
				: {}),
			...(params.input.preferredDeliveryType !== undefined
				? { preferredDeliveryType: params.input.preferredDeliveryType }
				: {}),
			...(params.input.defaultWarehouseId !== undefined
				? { defaultWarehouseId: params.input.defaultWarehouseId }
				: {}),
			...(params.input.internalNotes !== undefined
				? { internalNotes: params.input.internalNotes }
				: {}),
			...(params.input.isActive !== undefined
				? { isActive: params.input.isActive }
				: {}),
		},
		include: { defaultWarehouse: { select: { id: true, name: true } } },
	});

	return toSupplierDto(row);
}

export async function deleteSupplier(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; id: string },
): Promise<{ id: string }> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:write",
	);

	const existing = await db.supplier.findFirst({
		where: { id: params.id, workspaceId: workspace.id, deletedAt: null },
		select: { id: true },
	});
	if (!existing) {
		throw new AppError(404, "Supplier not found");
	}

	const poCount = await db.purchaseOrder.count({
		where: { supplierId: existing.id, deletedAt: null },
	});
	if (poCount > 0) {
		throw new AppError(
			409,
			"Supplier has existing purchase orders and cannot be deleted.",
		);
	}

	await db.supplier.update({
		where: { id: existing.id },
		data: { deletedAt: new Date() },
	});

	return { id: existing.id };
}
