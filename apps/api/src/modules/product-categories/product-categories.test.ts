import {
	type CreateLookupInput,
	createLookupSchema,
	type LookupListQuery,
} from "@workspace/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app";
import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import {
	createProductCategory,
	listProductCategories,
} from "./product-categories.service";

interface LookupRow {
	id: string;
	workspaceId: string;
	name: string;
	nameKey: string;
	createdById: string;
	createdAt: Date;
}

function ilikeContainsToRegExp(pattern: string): RegExp {
	let regex = "";
	for (let i = 0; i < pattern.length; i++) {
		const ch = pattern[i] ?? "";
		if (ch === "\\" && i + 1 < pattern.length) {
			const next = pattern[i + 1] ?? "";
			regex += next.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
			i++;
		} else if (ch === "%") {
			regex += ".*";
		} else if (ch === "_") {
			regex += ".";
		} else {
			regex += ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
		}
	}
	return new RegExp(regex, "i");
}

function makeInMemoryDb() {
	let seq = 1;
	const rows: LookupRow[] = [];
	const workspaces = [
		{ id: "ws-1", orgId: "org-1", createdById: "u-1", deletedAt: null },
		{ id: "ws-2", orgId: "org-1", createdById: "u-1", deletedAt: null },
		{ id: "ws-other", orgId: "org-2", createdById: "u-2", deletedAt: null },
	];
	const profiles = [
		{ userId: "u-1", accountType: "ORGANIZATION" as const, orgId: "org-1" },
		{ userId: "u-2", accountType: "ORGANIZATION" as const, orgId: "org-2" },
	];
	const members = [
		{ userId: "u-1", orgId: "org-1", role: "USER" as const },
		{ userId: "u-2", orgId: "org-2", role: "USER" as const },
	];

	const db = {
		profile: {
			findUnique: async ({ where }: { where: { userId: string } }) =>
				profiles.find((p) => p.userId === where.userId) ?? null,
		},
		member: {
			findUnique: async ({
				where,
			}: {
				where: { userId_orgId: { userId: string; orgId: string } };
			}) =>
				members.find(
					(m) =>
						m.userId === where.userId_orgId.userId &&
						m.orgId === where.userId_orgId.orgId,
				) ?? null,
		},
		workspace: {
			findFirst: async ({
				where,
			}: {
				where: { AND: Array<{ id?: string; orgId?: string }> };
			}) => {
				const id = where.AND[0]?.id;
				const orgId = where.AND[1]?.orgId;
				return (
					workspaces.find(
						(w) => w.id === id && w.orgId === orgId && w.deletedAt === null,
					) ?? null
				);
			},
		},
		productCategory: {
			findMany: async ({
				where,
				take,
			}: {
				where: {
					workspaceId: string;
					nameKey?: { not: string };
					name?: { contains: string; mode: "insensitive" };
				};
				take: number;
			}) => {
				const matcher = where.name
					? ilikeContainsToRegExp(where.name.contains)
					: null;
				return rows
					.filter(
						(r) =>
							r.workspaceId === where.workspaceId &&
							(where.nameKey?.not ? r.nameKey !== where.nameKey.not : true) &&
							(matcher ? matcher.test(r.name) : true),
					)
					.sort((a, b) => a.name.localeCompare(b.name))
					.slice(0, take)
					.map(({ id, name }) => ({ id, name }));
			},
			findUnique: async ({
				where,
			}: {
				where: {
					workspaceId_nameKey: { workspaceId: string; nameKey: string };
				};
			}) => {
				const found = rows.find(
					(r) =>
						r.workspaceId === where.workspaceId_nameKey.workspaceId &&
						r.nameKey === where.workspaceId_nameKey.nameKey,
				);
				return found ? { id: found.id, name: found.name } : null;
			},
			create: async ({
				data,
			}: {
				data: {
					workspaceId: string;
					name: string;
					nameKey: string;
					createdById: string;
				};
			}) => {
				await Promise.resolve();
				const exists = rows.some(
					(r) =>
						r.workspaceId === data.workspaceId && r.nameKey === data.nameKey,
				);
				if (exists) {
					throw new Prisma.PrismaClientKnownRequestError(
						"Unique constraint failed",
						{ code: "P2002", clientVersion: "7.10.1" },
					);
				}
				const row: LookupRow = {
					id: `cat-${seq++}`,
					...data,
					createdAt: new Date(),
				};
				rows.push(row);
				return { id: row.id, name: row.name };
			},
		},
	} as unknown as PrismaClient;

	return { db, rows };
}

const defaultQuery: LookupListQuery = { limit: 50 };

describe("product-categories lookup service & routes", () => {
	it("returns 401 for unauthenticated GET and POST requests", async () => {
		const getRes = await request(app).get(
			"/api/workspaces/01900000-0000-7000-8000-000000000001/product-categories",
		);
		expect(getRes.status).toBe(401);

		const postRes = await request(app)
			.post(
				"/api/workspaces/01900000-0000-7000-8000-000000000001/product-categories",
			)
			.send({ name: "Electronics" });
		expect(postRes.status).toBe(401);
	});

	it("lists empty when no categories exist", async () => {
		const { db } = makeInMemoryDb();
		const items = await listProductCategories(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			query: defaultQuery,
		});
		expect(items).toEqual([]);
	});

	it("creates, searches case-insensitively, and respects limit", async () => {
		const { db } = makeInMemoryDb();
		await createProductCategory(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: { name: "Electronics" },
		});
		await createProductCategory(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: { name: "Apparel" },
		});
		await createProductCategory(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: { name: "Home Goods" },
		});

		const searched = await listProductCategories(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			query: { search: "goods", limit: 50 },
		});
		expect(searched.map((i) => i.name)).toEqual(["Home Goods"]);

		const limited = await listProductCategories(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			query: { limit: 2 },
		});
		expect(limited.map((i) => i.name)).toEqual(["Apparel", "Electronics"]);
	});

	it("escapes LIKE wildcards % and _ in search", async () => {
		const { db } = makeInMemoryDb();
		await createProductCategory(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: { name: "50% Off" },
		});
		await createProductCategory(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: { name: "Cat_A" },
		});
		await createProductCategory(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: { name: "Regular" },
		});

		const pct = await listProductCategories(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			query: { search: "%", limit: 50 },
		});
		expect(pct.map((i) => i.name)).toEqual(["50% Off"]);

		const underscore = await listProductCategories(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			query: { search: "_", limit: 50 },
		});
		expect(underscore.map((i) => i.name)).toEqual(["Cat_A"]);
	});

	it("rejects duplicate with different case and extra spaces with 409 + existing item", async () => {
		const { db } = makeInMemoryDb();
		const created = await createProductCategory(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: { name: "Home Goods" },
		});

		const dupInput: CreateLookupInput = createLookupSchema.parse({
			name: "  HOME   goods ",
		});
		await expect(
			createProductCategory(db, {
				userId: "u-1",
				workspaceId: "ws-1",
				input: dupInput,
			}),
		).rejects.toMatchObject({
			status: 409,
			details: { id: created.id, name: "Home Goods" },
		});
	});

	it("returns plain 409 without details when P2002 row is gone before findUnique", async () => {
		const { db } = makeInMemoryDb();
		const customDb = {
			...db,
			productCategory: {
				...db.productCategory,
				create: async () => {
					throw new Prisma.PrismaClientKnownRequestError(
						"Unique constraint failed",
						{ code: "P2002", clientVersion: "7.10.1" },
					);
				},
				findUnique: async () => null,
			},
		} as unknown as PrismaClient;

		try {
			await createProductCategory(customDb, {
				userId: "u-1",
				workspaceId: "ws-1",
				input: { name: "Ghost" },
			});
			expect.unreachable("should have thrown");
		} catch (err) {
			expect(err).toBeInstanceOf(AppError);
			expect((err as AppError).status).toBe(409);
			expect((err as AppError).details).toBeUndefined();
		}
	});

	it("allows same name in two different workspaces", async () => {
		const { db } = makeInMemoryDb();
		const first = await createProductCategory(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: { name: "Books" },
		});
		const second = await createProductCategory(db, {
			userId: "u-1",
			workspaceId: "ws-2",
			input: { name: "Books" },
		});
		expect(first.id).not.toBe(second.id);
	});

	it("handles concurrent double create (one succeeds, one throws 409)", async () => {
		const { db } = makeInMemoryDb();
		const results = await Promise.allSettled([
			createProductCategory(db, {
				userId: "u-1",
				workspaceId: "ws-1",
				input: { name: "Concurrent Cat" },
			}),
			createProductCategory(db, {
				userId: "u-1",
				workspaceId: "ws-1",
				input: { name: "concurrent   cat" },
			}),
		]);

		const fulfilled = results.filter((r) => r.status === "fulfilled");
		const rejected = results.filter((r) => r.status === "rejected");
		expect(fulfilled).toHaveLength(1);
		expect(rejected).toHaveLength(1);
		expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
			status: 409,
			details: { name: "Concurrent Cat" },
		});
	});

	it("returns 404 when user lacks access to the workspace", async () => {
		const { db } = makeInMemoryDb();
		await expect(
			listProductCategories(db, {
				userId: "u-1",
				workspaceId: "ws-other",
				query: defaultQuery,
			}),
		).rejects.toMatchObject({ status: 404 });

		await expect(
			createProductCategory(db, {
				userId: "u-1",
				workspaceId: "ws-other",
				input: { name: "Blocked" },
			}),
		).rejects.toMatchObject({ status: 404 });
	});

	it("rejects empty and over-100-char names in schema", () => {
		expect(createLookupSchema.safeParse({ name: "" }).success).toBe(false);
		expect(createLookupSchema.safeParse({ name: "   " }).success).toBe(false);
		expect(
			createLookupSchema.safeParse({ name: "x".repeat(101) }).success,
		).toBe(false);
	});

	it("excludes system Unassigned rows from list and blocks manual Unassigned creation", async () => {
		const { db, rows } = makeInMemoryDb();
		rows.push({
			id: "cat-unassigned",
			workspaceId: "ws-1",
			name: "Unassigned",
			nameKey: "unassigned",
			createdById: "u-1",
			createdAt: new Date(),
		});
		await createProductCategory(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: { name: "Electronics" },
		});

		const all = await listProductCategories(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			query: defaultQuery,
		});
		expect(all.map((i) => i.name)).toEqual(["Electronics"]);

		const searched = await listProductCategories(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			query: { search: "unass", limit: 50 },
		});
		expect(searched).toEqual([]);

		await expect(
			createProductCategory(db, {
				userId: "u-1",
				workspaceId: "ws-1",
				input: { name: "  unassigned " },
			}),
		).rejects.toMatchObject({ status: 400 });
	});
});
