import {
	type CreateLookupInput,
	type LookupItem,
	type LookupListQuery,
	normalizeLookupName,
} from "@workspace/shared";
import type { Request, Response } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import {
	getAccessibleWorkspace,
	loadActor,
	resolveWorkspaceRole,
} from "../../lib/actor";
import { AppError } from "../../lib/app-error";
import { type Action, assertCan } from "../../lib/policy";

export interface CatalogLookupDelegate {
	findMany(args: {
		where: {
			workspaceId: string;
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

export async function resolveWorkspaceCatalogAccess(
	db: PrismaClient,
	userId: string,
	workspaceId: string,
	action: Extract<
		Action,
		| "catalog:read"
		| "catalog:write"
		| "report:read"
		| "report:write"
		| "purchase-order:read"
		| "purchase-order:write"
	>,
) {
	const actor = await loadActor(db, userId);
	const workspace = await getAccessibleWorkspace(db, actor, workspaceId);
	const resolvedRole = await resolveWorkspaceRole(db, actor, workspace);
	assertCan(actor, action, { resolvedRole });
	return workspace;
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
		name?: { contains: string; mode: "insensitive" };
	} = {
		workspaceId: workspace.id,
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
