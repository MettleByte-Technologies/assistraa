import {
	type CreateWarehouseInput,
	createWarehouseSchema,
	updateWarehouseSchema,
} from "@workspace/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app";
import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import {
	createWarehouse,
	deleteWarehouse,
	getWarehouse,
	listWarehouses,
	updateWarehouse,
} from "./warehouses.service";

interface WarehouseRow {
	id: string;
	workspaceId: string;
	name: string;
	nameKey: string;
	s2Code: string;
	email: string | null;
	phone: string | null;
	contactPerson: string | null;
	address1: string;
	address2: string | null;
	address3: string | null;
	pinCode: string;
	city: string;
	state: string;
	country: string;
	status: "ACTIVE" | "INACTIVE";
	createdById: string;
	createdAt: Date;
	updatedAt: Date;
	deletedAt: Date | null;
}

function makeInMemoryDb() {
	let seq = 1;
	const rows: WarehouseRow[] = [];
	const stockRows: Array<{ warehouseId: string; quantity: number }> = [];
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

	function matchWhere(
		row: WarehouseRow,
		where: {
			id?: string | { not?: string };
			workspaceId?: string;
			nameKey?: string;
			deletedAt?: null;
			status?: "ACTIVE" | "INACTIVE";
			OR?: Array<Record<string, { contains: string; mode: "insensitive" }>>;
		},
	): boolean {
		if (typeof where.id === "string" && row.id !== where.id) return false;
		if (
			typeof where.id === "object" &&
			where.id.not !== undefined &&
			row.id === where.id.not
		) {
			return false;
		}
		if (
			where.workspaceId !== undefined &&
			row.workspaceId !== where.workspaceId
		)
			return false;
		if (where.nameKey !== undefined && row.nameKey !== where.nameKey)
			return false;
		if (where.deletedAt === null && row.deletedAt !== null) return false;
		if (where.status !== undefined && row.status !== where.status) return false;
		if (where.OR && where.OR.length > 0) {
			const matched = where.OR.some((clause) => {
				const [field, cond] = Object.entries(clause)[0] ?? [];
				if (!field || !cond) return false;
				const val = row[field as keyof WarehouseRow];
				if (typeof val !== "string") return false;
				return ilikeContainsToRegExp(cond.contains).test(val);
			});
			if (!matched) return false;
		}
		return true;
	}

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
		warehouse: {
			findMany: async ({
				where,
				orderBy = [{ name: "asc" }, { id: "asc" }],
				skip = 0,
				take = 20,
			}: {
				where: Parameters<typeof matchWhere>[1];
				orderBy?: Array<Record<string, "asc" | "desc">>;
				skip?: number;
				take?: number;
			}) => {
				const [primary] = orderBy;
				const [sortField, sortDir] = Object.entries(
					primary ?? { name: "asc" },
				)[0] ?? ["name", "asc"];
				const dir = sortDir === "desc" ? -1 : 1;
				return rows
					.filter((r) => matchWhere(r, where))
					.sort((a, b) => {
						const av = String(a[sortField as keyof WarehouseRow] ?? "");
						const bv = String(b[sortField as keyof WarehouseRow] ?? "");
						return av.localeCompare(bv) * dir || a.id.localeCompare(b.id);
					})
					.slice(skip, skip + take);
			},
			count: async ({ where }: { where: Parameters<typeof matchWhere>[1] }) =>
				rows.filter((r) => matchWhere(r, where)).length,
			findFirst: async ({
				where,
			}: {
				where: Parameters<typeof matchWhere>[1];
			}) => rows.find((r) => matchWhere(r, where)) ?? null,
			create: async ({
				data,
			}: {
				data: Omit<
					WarehouseRow,
					"id" | "createdAt" | "updatedAt" | "deletedAt"
				>;
			}) => {
				await Promise.resolve();
				const dup = rows.some(
					(r) =>
						r.workspaceId === data.workspaceId &&
						r.nameKey === data.nameKey &&
						r.deletedAt === null,
				);
				if (dup) {
					throw new Prisma.PrismaClientKnownRequestError(
						"Unique constraint failed",
						{ code: "P2002", clientVersion: "7.10.1" },
					);
				}
				const now = new Date();
				const row: WarehouseRow = {
					id: `wh-${String(seq++).padStart(3, "0")}`,
					...data,
					createdAt: now,
					updatedAt: now,
					deletedAt: null,
				};
				rows.push(row);
				return row;
			},
			update: async ({
				where,
				data,
			}: {
				where: { id: string };
				data: Partial<WarehouseRow>;
			}) => {
				const row = rows.find((r) => r.id === where.id);
				if (!row) throw new Error("Not found");
				const nextNameKey = data.nameKey ?? row.nameKey;
				const nextDeletedAt =
					data.deletedAt !== undefined ? data.deletedAt : row.deletedAt;
				if (nextDeletedAt === null) {
					const dup = rows.some(
						(r) =>
							r.id !== row.id &&
							r.workspaceId === row.workspaceId &&
							r.nameKey === nextNameKey &&
							r.deletedAt === null,
					);
					if (dup) {
						throw new Prisma.PrismaClientKnownRequestError(
							"Unique constraint failed",
							{ code: "P2002", clientVersion: "7.10.1" },
						);
					}
				}
				Object.assign(row, data, { updatedAt: new Date() });
				return row;
			},
		},
		stock: {
			count: async ({
				where,
			}: {
				where: { warehouseId: string; quantity: { gt: number } };
			}) =>
				stockRows.filter(
					(s) =>
						s.warehouseId === where.warehouseId &&
						s.quantity > where.quantity.gt,
				).length,
		},
	} as unknown as PrismaClient;

	return { db, rows, stockRows };
}

const baseInput: CreateWarehouseInput = {
	name: "West Coast Hub",
	s2Code: "WCH-01",
	address1: "100 Harbor Blvd",
	pinCode: "90001",
	city: "Los Angeles",
	state: "CA",
	country: "US",
	status: "ACTIVE",
};

describe("warehouses service & routes", () => {
	it("returns 401 for unauthenticated requests on all 5 routes", async () => {
		const base =
			"/api/workspaces/01900000-0000-7000-8000-000000000001/warehouses";
		const id = "01900000-0000-7000-8000-000000000002";

		expect((await request(app).get(base)).status).toBe(401);
		expect((await request(app).get(`${base}/${id}`)).status).toBe(401);
		expect((await request(app).post(base).send(baseInput)).status).toBe(401);
		expect(
			(await request(app).patch(`${base}/${id}`).send({ name: "X" })).status,
		).toBe(401);
		expect((await request(app).delete(`${base}/${id}`)).status).toBe(401);
	});

	it("creates with all fields and with only required fields", async () => {
		const { db } = makeInMemoryDb();
		const full = await createWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: {
				...baseInput,
				email: "ops@example.com",
				phone: "+1 555-0100",
				contactPerson: "Jane Doe",
				address2: "Suite 200",
				address3: "Dock B",
			},
		});
		expect(full.email).toBe("ops@example.com");
		expect(full.address3).toBe("Dock B");

		const minInput = createWarehouseSchema.parse({
			name: "East Hub",
			s2Code: "EH-01",
			address1: "50 Pier St",
			pinCode: "10001",
			city: "New York",
			state: "NY",
			country: "US",
		});
		const minimal = await createWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: minInput,
		});
		expect(minimal.status).toBe("ACTIVE");
		expect(minimal.email).toBeNull();
		expect(minimal.address2).toBeNull();
	});

	it("validates name, s2Code, email, phone, pinCode, country", () => {
		expect(
			createWarehouseSchema.safeParse({ ...baseInput, name: "   " }).success,
		).toBe(false);
		expect(
			createWarehouseSchema.safeParse({ ...baseInput, s2Code: "" }).success,
		).toBe(false);
		expect(
			createWarehouseSchema.safeParse({ ...baseInput, email: "not-an-email" })
				.success,
		).toBe(false);
		expect(
			createWarehouseSchema.safeParse({ ...baseInput, phone: "abc123" })
				.success,
		).toBe(false);
		expect(
			createWarehouseSchema.safeParse({ ...baseInput, pinCode: 90001 }).success,
		).toBe(false);
		expect(
			createWarehouseSchema.safeParse({ ...baseInput, country: "UK" }).success,
		).toBe(false);
	});

	it("rejects active duplicate with different case (409) and allows recreate after soft delete", async () => {
		const { db } = makeInMemoryDb();
		const first = await createWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: baseInput,
		});

		await expect(
			createWarehouse(db, {
				userId: "u-1",
				workspaceId: "ws-1",
				input: { ...baseInput, name: "  west   COAST hub " },
			}),
		).rejects.toMatchObject({
			status: 409,
			details: { id: first.id, name: "West Coast Hub" },
		});

		await deleteWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			id: first.id,
		});

		const recreated = await createWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: baseInput,
		});
		expect(recreated.id).not.toBe(first.id);
	});

	it("allows same name in two different workspaces", async () => {
		const { db } = makeInMemoryDb();
		const w1 = await createWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: baseInput,
		});
		const w2 = await createWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-2",
			input: baseInput,
		});
		expect(w1.id).not.toBe(w2.id);
	});

	it("supports partial edit, clearing optional fields, case-only rename, and 409 on another active name", async () => {
		const { db } = makeInMemoryDb();
		const first = await createWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: {
				...baseInput,
				email: "a@example.com",
				phone: "555-1234",
				contactPerson: "Bob",
				address2: "Floor 2",
				address3: "Bay 4",
			},
		});
		const second = await createWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: { ...baseInput, name: "Central Hub" },
		});

		// Case-only rename to self must not 409
		const selfRenamed = await updateWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			id: first.id,
			input: updateWarehouseSchema.parse({ name: "west coast HUB" }),
		});
		expect(selfRenamed.name).toBe("west coast HUB");

		// Clear optional fields with null and ""
		const cleared = await updateWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			id: first.id,
			input: updateWarehouseSchema.parse({
				email: null,
				phone: "",
				contactPerson: null,
				address2: "",
				address3: null,
			}),
		});
		expect(cleared.email).toBeNull();
		expect(cleared.phone).toBeNull();
		expect(cleared.contactPerson).toBeNull();
		expect(cleared.address2).toBeNull();
		expect(cleared.address3).toBeNull();

		// Rename to another active warehouse -> 409
		await expect(
			updateWarehouse(db, {
				userId: "u-1",
				workspaceId: "ws-1",
				id: first.id,
				input: updateWarehouseSchema.parse({ name: "central hub" }),
			}),
		).rejects.toMatchObject({
			status: 409,
			details: { id: second.id, name: "Central Hub" },
		});
	});

	it("views warehouse, returns 404 across workspaces, and 404 after delete", async () => {
		const { db } = makeInMemoryDb();
		const created = await createWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: baseInput,
		});

		const viewed = await getWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			id: created.id,
		});
		expect(viewed.id).toBe(created.id);

		await expect(
			getWarehouse(db, {
				userId: "u-1",
				workspaceId: "ws-2",
				id: created.id,
			}),
		).rejects.toMatchObject({ status: 404 });

		await deleteWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			id: created.id,
		});

		await expect(
			getWarehouse(db, { userId: "u-1", workspaceId: "ws-1", id: created.id }),
		).rejects.toMatchObject({ status: 404 });
		await expect(
			updateWarehouse(db, {
				userId: "u-1",
				workspaceId: "ws-1",
				id: created.id,
				input: { city: "Seattle" },
			}),
		).rejects.toMatchObject({ status: 404 });
		await expect(
			deleteWarehouse(db, {
				userId: "u-1",
				workspaceId: "ws-1",
				id: created.id,
			}),
		).rejects.toMatchObject({ status: 404 });
	});

	it("rejects deleting a warehouse that still has stock (409)", async () => {
		const { db, stockRows } = makeInMemoryDb();
		const created = await createWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: baseInput,
		});
		stockRows.push({ warehouseId: created.id, quantity: 5 });

		await expect(
			deleteWarehouse(db, {
				userId: "u-1",
				workspaceId: "ws-1",
				id: created.id,
			}),
		).rejects.toMatchObject({
			status: 409,
			message: "Warehouse has stock. Clear its stock before deleting.",
		});

		const stock = stockRows[0];
		if (!stock) throw new Error("expected a stock row");
		stock.quantity = 0;
		await expect(
			deleteWarehouse(db, {
				userId: "u-1",
				workspaceId: "ws-1",
				id: created.id,
			}),
		).resolves.toEqual({ id: created.id });
	});

	it("paginates, orders by name asc then id, filters by status, and excludes deleted rows", async () => {
		const { db } = makeInMemoryDb();
		const beta = await createWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: { ...baseInput, name: "Beta", status: "ACTIVE" },
		});
		await createWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: { ...baseInput, name: "Alpha", status: "INACTIVE" },
		});
		await createWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: { ...baseInput, name: "Gamma", status: "ACTIVE" },
		});
		await deleteWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			id: beta.id,
		});

		const page1 = await listWarehouses(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			query: { page: 1, pageSize: 1, sortBy: "name", sortOrder: "asc" },
		});
		expect(page1.total).toBe(2);
		expect(page1.items.map((w) => w.name)).toEqual(["Alpha"]);

		const page2 = await listWarehouses(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			query: { page: 2, pageSize: 1, sortBy: "name", sortOrder: "asc" },
		});
		expect(page2.items.map((w) => w.name)).toEqual(["Gamma"]);

		const activeOnly = await listWarehouses(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			query: {
				page: 1,
				pageSize: 20,
				status: "ACTIVE",
				sortBy: "name",
				sortOrder: "asc",
			},
		});
		expect(activeOnly.total).toBe(1);
		expect(activeOnly.items.map((w) => w.name)).toEqual(["Gamma"]);
	});

	it("searches across name/address with escaped LIKE wildcards and sorts by field/order", async () => {
		const { db } = makeInMemoryDb();
		await createWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: {
				...baseInput,
				name: "100% Fulfillment",
				city: "Austin",
				status: "ACTIVE",
			},
		});
		await createWarehouse(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: {
				...baseInput,
				name: "Bravo Hub",
				city: "Youngstown",
				status: "INACTIVE",
			},
		});

		const pct = await listWarehouses(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			query: {
				page: 1,
				pageSize: 20,
				search: "%",
				sortBy: "name",
				sortOrder: "asc",
			},
		});
		expect(pct.items.map((w) => w.name)).toEqual(["100% Fulfillment"]);

		const byCity = await listWarehouses(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			query: {
				page: 1,
				pageSize: 20,
				search: "youngstown",
				sortBy: "name",
				sortOrder: "asc",
			},
		});
		expect(byCity.items.map((w) => w.name)).toEqual(["Bravo Hub"]);

		const desc = await listWarehouses(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			query: { page: 1, pageSize: 20, sortBy: "name", sortOrder: "desc" },
		});
		expect(desc.items.map((w) => w.name)).toEqual([
			"Bravo Hub",
			"100% Fulfillment",
		]);
	});

	it("returns 404 when user lacks access to the workspace", async () => {
		const { db } = makeInMemoryDb();
		await expect(
			listWarehouses(db, {
				userId: "u-1",
				workspaceId: "ws-other",
				query: { page: 1, pageSize: 20, sortBy: "name", sortOrder: "asc" },
			}),
		).rejects.toMatchObject({ status: 404 });
	});

	it("handles concurrent duplicate create (one succeeds, one throws 409)", async () => {
		const { db } = makeInMemoryDb();
		const results = await Promise.allSettled([
			createWarehouse(db, {
				userId: "u-1",
				workspaceId: "ws-1",
				input: baseInput,
			}),
			createWarehouse(db, {
				userId: "u-1",
				workspaceId: "ws-1",
				input: { ...baseInput, name: "west coast hub" },
			}),
		]);

		const fulfilled = results.filter((r) => r.status === "fulfilled");
		const rejected = results.filter((r) => r.status === "rejected");
		expect(fulfilled).toHaveLength(1);
		expect(rejected).toHaveLength(1);
		expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
			status: 409,
			details: { name: "West Coast Hub" },
		});
	});
});
