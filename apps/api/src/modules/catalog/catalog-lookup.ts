import {
	type AccountType,
	type CreateLookupInput,
	type LookupItem,
	type LookupListQuery,
	normalizeLookupName,
	type Role,
	UNASSIGNED_LOOKUP_NAME,
	UNASSIGNED_LOOKUP_NAME_KEY,
} from "@workspace/shared";
import type { Request, Response } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import {
	Prisma,
	type PrismaClient,
	type Workspace,
} from "../../generated/prisma/client";
import {
	getAccessibleWorkspace,
	loadActor,
	resolveWorkspaceRole,
} from "../../lib/actor";
import { AppError } from "../../lib/app-error";
import {
	type Action,
	assertCan,
	evaluateWorkspaceAccess,
} from "../../lib/policy";

export interface CatalogLookupDelegate {
	findMany(args: {
		where: {
			workspaceId: string;
			nameKey?: { not: string };
			name?: { contains: string; mode: "insensitive" };
		};
		orderBy: { name: "asc" };
		take: number;
		select: { id: true; name: true };
	}): Promise<LookupItem[]>;
	findUnique(args: {
		where: {
			workspaceId_nameKey: { workspaceId: string; nameKey: string };
		};
		select: { id: true; name: true };
	}): Promise<LookupItem | null>;
	create(args: {
		data: {
			workspaceId: string;
			name: string;
			nameKey: string;
			createdById: string;
		};
		select: { id: true; name: true };
	}): Promise<LookupItem>;
}

/**
 * Prisma 7 compiles `contains` to `ILIKE ('%' || $1 || '%')` without escaping
 * SQL LIKE wildcards (`%`, `_`, `\`) in `$1`, so we escape them explicitly.
 */
export function escapeLikePattern(term: string): string {
	return term.replace(/[\\%_]/g, "\\$&");
}

export function isUniqueViolation(err: unknown): boolean {
	if (err instanceof Prisma.PrismaClientKnownRequestError) {
		return err.code === "P2002";
	}
	if (typeof err === "object" && err !== null && "code" in err) {
		const code = err.code;
		return code === "P2002" || code === "23505";
	}
	return false;
}

export type WorkspaceAccessAction = Extract<
	Action,
	| "catalog:read"
	| "catalog:write"
	| "report:read"
	| "report:write"
	| "purchase-order:read"
	| "purchase-order:write"
>;

interface WorkspaceAccessQueryRow {
	accountType: AccountType | null;
	profileOrgId: string | null;
	memberRole: Role | null;
	workspaceId: string | null;
	workspaceName: string | null;
	workspaceOrgId: string | null;
	workspaceCreatedById: string | null;
	workspaceIsPersonal: boolean | null;
	workspaceDeletedAt: Date | null;
	workspaceCreatedAt: Date | null;
	workspaceUpdatedAt: Date | null;
	hasWorkspaceMembership: boolean;
	workspaceMemberRole: Role | null;
	hasLineageAccess: boolean;
}

/** Legacy 3-query workspace access resolver kept for differential testing and mock-db unit tests. */
export async function resolveWorkspaceCatalogAccessLegacy(
	db: PrismaClient,
	userId: string,
	workspaceId: string,
	action: WorkspaceAccessAction,
): Promise<Workspace> {
	const actor = await loadActor(db, userId);
	const workspace = await getAccessibleWorkspace(db, actor, workspaceId);
	const resolvedRole = await resolveWorkspaceRole(db, actor, workspace);
	assertCan(actor, action, { resolvedRole });
	return workspace;
}

export async function resolveWorkspaceCatalogAccess(
	db: PrismaClient,
	userId: string,
	workspaceId: string,
	action: WorkspaceAccessAction,
): Promise<Workspace> {
	if (typeof (db as { $executeRaw?: unknown }).$executeRaw !== "function") {
		return resolveWorkspaceCatalogAccessLegacy(db, userId, workspaceId, action);
	}

	const rows = await db.$queryRaw<WorkspaceAccessQueryRow[]>(
		Prisma.sql`
			SELECT
				p."accountType" AS "accountType",
				p."orgId" AS "profileOrgId",
				m."role" AS "memberRole",
				w."id" AS "workspaceId",
				w."name" AS "workspaceName",
				w."orgId" AS "workspaceOrgId",
				w."createdById" AS "workspaceCreatedById",
				w."isPersonal" AS "workspaceIsPersonal",
				w."deletedAt" AS "workspaceDeletedAt",
				w."createdAt" AS "workspaceCreatedAt",
				w."updatedAt" AS "workspaceUpdatedAt",
				(wm."userId" IS NOT NULL) AS "hasWorkspaceMembership",
				wm."role" AS "workspaceMemberRole",
				CASE
					WHEN w."createdById" IS NOT NULL THEN EXISTS (
						SELECT 1
						FROM "invite_lineage" il
						WHERE il."descendantId" = w."createdById"
							AND il."ancestorId" = ${userId}::uuid
					)
					ELSE false
				END AS "hasLineageAccess"
			FROM (SELECT 1) AS _probe
			LEFT JOIN "profile" p ON p."userId" = ${userId}::uuid
			LEFT JOIN "member" m
				ON m."userId" = ${userId}::uuid
				AND m."orgId" = p."orgId"
			LEFT JOIN "workspace" w ON w."id" = ${workspaceId}::uuid
			LEFT JOIN "workspace_member" wm
				ON wm."workspaceId" = w."id"
				AND wm."userId" = ${userId}::uuid
		`,
	);

	const row = rows[0];
	if (!row) {
		throw new AppError(404, "Workspace not found");
	}

	evaluateWorkspaceAccess(userId, action, row);

	if (
		!row.workspaceId ||
		!row.workspaceName ||
		!row.workspaceCreatedById ||
		!row.workspaceCreatedAt ||
		!row.workspaceUpdatedAt
	) {
		throw new AppError(404, "Workspace not found");
	}

	return {
		id: row.workspaceId,
		name: row.workspaceName,
		orgId: row.workspaceOrgId,
		createdById: row.workspaceCreatedById,
		isPersonal: Boolean(row.workspaceIsPersonal),
		deletedAt: row.workspaceDeletedAt,
		createdAt: row.workspaceCreatedAt,
		updatedAt: row.workspaceUpdatedAt,
	};
}

export async function listCatalogLookups(
	db: PrismaClient,
	delegate: CatalogLookupDelegate,
	params: {
		userId: string;
		workspaceId: string;
		query: LookupListQuery;
	},
): Promise<LookupItem[]> {
	const actor = await loadActor(db, params.userId);
	const workspace = await getAccessibleWorkspace(db, actor, params.workspaceId);
	const resolvedRole = await resolveWorkspaceRole(db, actor, workspace);
	assertCan(actor, "catalog:read", { resolvedRole });

	const search = params.query.search;
	const where: {
		workspaceId: string;
		nameKey: { not: string };
		name?: { contains: string; mode: "insensitive" };
	} = {
		workspaceId: workspace.id,
		// System-created "Unassigned" rows from report imports are hidden from user dropdowns.
		nameKey: { not: UNASSIGNED_LOOKUP_NAME_KEY },
	};

	if (search && search.length > 0) {
		where.name = {
			contains: escapeLikePattern(search),
			mode: "insensitive",
		};
	}

	return delegate.findMany({
		where,
		orderBy: { name: "asc" },
		take: params.query.limit,
		select: { id: true, name: true },
	});
}

export async function createCatalogLookup(
	db: PrismaClient,
	delegate: CatalogLookupDelegate,
	params: {
		userId: string;
		workspaceId: string;
		input: CreateLookupInput;
		label: string;
	},
): Promise<LookupItem> {
	const actor = await loadActor(db, params.userId);
	const workspace = await getAccessibleWorkspace(db, actor, params.workspaceId);
	const resolvedRole = await resolveWorkspaceRole(db, actor, workspace);
	assertCan(actor, "catalog:write", { resolvedRole });

	const name = normalizeLookupName(params.input.name);
	const nameKey = name.toLowerCase();

	if (nameKey === UNASSIGNED_LOOKUP_NAME_KEY) {
		throw new AppError(
			400,
			`"${UNASSIGNED_LOOKUP_NAME}" is reserved and cannot be created manually.`,
			"VALIDATION_ERROR",
			{ field: "name" },
		);
	}

	try {
		return await delegate.create({
			data: {
				workspaceId: workspace.id,
				name,
				nameKey,
				createdById: params.userId,
			},
			select: { id: true, name: true },
		});
	} catch (err) {
		if (
			err instanceof Prisma.PrismaClientKnownRequestError &&
			err.code === "P2002"
		) {
			const existing = await delegate.findUnique({
				where: {
					workspaceId_nameKey: {
						workspaceId: workspace.id,
						nameKey,
					},
				},
				select: { id: true, name: true },
			});

			throw new AppError(
				409,
				`${params.label} already exists`,
				"CONFLICT",
				existing ? { id: existing.id, name: existing.name } : undefined,
			);
		}
		throw err;
	}
}

function extractAuthUserId(locals: Record<string, unknown>): string | null {
	const authUser = locals.authUser;
	if (
		typeof authUser === "object" &&
		authUser !== null &&
		"id" in authUser &&
		typeof authUser.id === "string"
	) {
		return authUser.id;
	}
	return null;
}

export function createLookupPostRateLimiter() {
	return rateLimit({
		windowMs: 60 * 1000,
		limit: 60,
		standardHeaders: true,
		legacyHeaders: false,
		keyGenerator: (req: Request, res: Response) =>
			extractAuthUserId(res.locals) ?? ipKeyGenerator(req.ip ?? "127.0.0.1"),
	});
}
