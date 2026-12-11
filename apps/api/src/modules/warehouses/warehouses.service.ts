import {
	type CreateWarehouseInput,
	countryCodeSchema,
	normalizeLookupName,
	type Paginated,
	type UpdateWarehouseInput,
	type WarehouseDto,
	type WarehouseListQuery,
} from "@workspace/shared";
import {
	Prisma,
	type PrismaClient,
	type Warehouse,
} from "../../generated/prisma/client";
import {
	getAccessibleWorkspace,
	loadActor,
	resolveWorkspaceRole,
} from "../../lib/actor";
import { AppError } from "../../lib/app-error";
import { assertCan } from "../../lib/policy";
import { escapeLikePattern } from "../catalog/catalog-lookup";

function toWarehouseDto(row: Warehouse): WarehouseDto {
	return {
		id: row.id,
		workspaceId: row.workspaceId,
		name: row.name,
		s2Code: row.s2Code,
		email: row.email,
		phone: row.phone,
		contactPerson: row.contactPerson,
		address1: row.address1,
		address2: row.address2,
		address3: row.address3,
		pinCode: row.pinCode,
		city: row.city,
		state: row.state,
		country: countryCodeSchema.parse(row.country),
		status: row.status,
		createdById: row.createdById,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
	};
}

function isUniqueViolation(err: unknown): boolean {
	if (err instanceof Prisma.PrismaClientKnownRequestError) {
		return err.code === "P2002";
	}
	if (typeof err === "object" && err !== null && "code" in err) {
		const code = err.code;
		return code === "P2002" || code === "23505";
	}
	return false;
}

async function resolveWorkspaceCatalogAccess(
	db: PrismaClient,
	userId: string,
	workspaceId: string,
	action: "catalog:read" | "catalog:write",
) {
	const actor = await loadActor(db, userId);
	const workspace = await getAccessibleWorkspace(db, actor, workspaceId);
	const resolvedRole = await resolveWorkspaceRole(db, actor, workspace);
	assertCan(actor, action, { resolvedRole });
	return workspace;
}

async function throwConflictForActiveName(
	db: PrismaClient,
	workspaceId: string,
	nameKey: string,
	excludeId?: string,
): Promise<never> {
	const existing = await db.warehouse.findFirst({
		where: {
			workspaceId,
			nameKey,
			deletedAt: null,
			...(excludeId ? { id: { not: excludeId } } : {}),
		},
		select: { id: true, name: true },
	});

	throw new AppError(
		409,
		"Warehouse already exists",
		"CONFLICT",
		existing ? { id: existing.id, name: existing.name } : undefined,
	);
}

export async function listWarehouses(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		query: WarehouseListQuery;
	},
): Promise<Paginated<WarehouseDto>> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:read",
	);

	const search = params.query.search;
	const escapedSearch = search ? escapeLikePattern(search) : undefined;
	const where: Prisma.WarehouseWhereInput = {
		workspaceId: workspace.id,
		deletedAt: null,
		...(params.query.status ? { status: params.query.status } : {}),
		...(escapedSearch
			? {
					OR: [
						{ name: { contains: escapedSearch, mode: "insensitive" } },
						{ address1: { contains: escapedSearch, mode: "insensitive" } },
						{ city: { contains: escapedSearch, mode: "insensitive" } },
						{ state: { contains: escapedSearch, mode: "insensitive" } },
						{ pinCode: { contains: escapedSearch, mode: "insensitive" } },
					],
				}
			: {}),
	};

	const sortBy = params.query.sortBy ?? "name";
	const sortOrder = params.query.sortOrder ?? "asc";
	const primaryOrderBy: Prisma.WarehouseOrderByWithRelationInput =
		sortBy === "address1"
			? { address1: sortOrder }
			: sortBy === "status"
				? { status: sortOrder }
				: { name: sortOrder };

	const { page, pageSize } = params.query;
	const [rows, total] = await Promise.all([
		db.warehouse.findMany({
			where,
			orderBy: [primaryOrderBy, { id: "asc" }],
			skip: (page - 1) * pageSize,
			take: pageSize,
		}),
		db.warehouse.count({ where }),
	]);

	return {
		items: rows.map(toWarehouseDto),
		page,
		pageSize,
		total,
	};
}

export async function getWarehouse(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; id: string },
): Promise<WarehouseDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:read",
	);

	const row = await db.warehouse.findFirst({
		where: {
			id: params.id,
			workspaceId: workspace.id,
			deletedAt: null,
		},
	});

	if (!row) {
		throw new AppError(404, "Warehouse not found");
	}

	return toWarehouseDto(row);
}

export async function createWarehouse(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		input: CreateWarehouseInput;
	},
): Promise<WarehouseDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:write",
	);

	const name = normalizeLookupName(params.input.name);
	const nameKey = name.toLowerCase();

	try {
		const row = await db.warehouse.create({
			data: {
				workspaceId: workspace.id,
				name,
				nameKey,
				s2Code: params.input.s2Code,
				email: params.input.email ?? null,
				phone: params.input.phone ?? null,
				contactPerson: params.input.contactPerson ?? null,
				address1: params.input.address1,
				address2: params.input.address2 ?? null,
				address3: params.input.address3 ?? null,
				pinCode: params.input.pinCode,
				city: params.input.city,
				state: params.input.state,
				country: params.input.country,
				status: params.input.status,
				createdById: params.userId,
			},
		});
		return toWarehouseDto(row);
	} catch (err) {
		if (isUniqueViolation(err)) {
			return throwConflictForActiveName(db, workspace.id, nameKey);
		}
		throw err;
	}
}

export async function updateWarehouse(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		id: string;
		input: UpdateWarehouseInput;
	},
): Promise<WarehouseDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:write",
	);

	const existing = await db.warehouse.findFirst({
		where: {
			id: params.id,
			workspaceId: workspace.id,
			deletedAt: null,
		},
	});

	if (!existing) {
		throw new AppError(404, "Warehouse not found");
	}

	const nextName =
		params.input.name !== undefined
			? normalizeLookupName(params.input.name)
			: undefined;
	const nextNameKey =
		nextName !== undefined ? nextName.toLowerCase() : existing.nameKey;

	try {
		const row = await db.warehouse.update({
			where: { id: existing.id },
			data: {
				...(nextName !== undefined
					? { name: nextName, nameKey: nextNameKey }
					: {}),
				...(params.input.s2Code !== undefined
					? { s2Code: params.input.s2Code }
					: {}),
				...(params.input.email !== undefined
					? { email: params.input.email }
					: {}),
				...(params.input.phone !== undefined
					? { phone: params.input.phone }
					: {}),
				...(params.input.contactPerson !== undefined
					? { contactPerson: params.input.contactPerson }
					: {}),
				...(params.input.address1 !== undefined
					? { address1: params.input.address1 }
					: {}),
				...(params.input.address2 !== undefined
					? { address2: params.input.address2 }
					: {}),
				...(params.input.address3 !== undefined
					? { address3: params.input.address3 }
					: {}),
				...(params.input.pinCode !== undefined
					? { pinCode: params.input.pinCode }
					: {}),
				...(params.input.city !== undefined ? { city: params.input.city } : {}),
				...(params.input.state !== undefined
					? { state: params.input.state }
					: {}),
				...(params.input.country !== undefined
					? { country: params.input.country }
					: {}),
				...(params.input.status !== undefined
					? { status: params.input.status }
					: {}),
			},
		});
		return toWarehouseDto(row);
	} catch (err) {
		if (isUniqueViolation(err)) {
			return throwConflictForActiveName(
				db,
				workspace.id,
				nextNameKey,
				existing.id,
			);
		}
		throw err;
	}
}

export async function deleteWarehouse(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; id: string },
): Promise<{ id: string }> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:write",
	);

	const existing = await db.warehouse.findFirst({
		where: {
			id: params.id,
			workspaceId: workspace.id,
			deletedAt: null,
		},
		select: { id: true },
	});

	if (!existing) {
		throw new AppError(404, "Warehouse not found");
	}

	// TODO(PHASE-5): Reject deletion if warehouse has stock.

	await db.warehouse.update({
		where: { id: existing.id },
		data: { deletedAt: new Date() },
	});

	return { id: existing.id };
}
