import {
	bulkDeleteInventorySchema,
	bulkUpdateInventorySchema,
	inventoryFilterQuerySchema,
	inventoryListQuerySchema,
	updateInventorySchema,
} from "@workspace/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app";
import type { PrismaClient } from "../../generated/prisma/client";
import {
	bulkDeleteInventory,
	bulkUpdateInventory,
	exportInventoryCsv,
	listInventoryRows,
	updateInventoryStock,
} from "./inventory.service";

interface BrandRow {
	id: string;
	workspaceId: string;
	name: string;
}

interface ProductRow {
	id: string;
	workspaceId: string;
	brandId: string;
	name: string;
	asin: string | null;
	fulfillment: "DROPSHIP" | "FBA" | "FBM" | "WFS";
	deletedAt: Date | null;
}

interface WarehouseRow {
	id: string;
	workspaceId: string;
	name: string;
	status: "ACTIVE" | "INACTIVE";
	deletedAt: Date | null;
}

interface StockRow {
	id: string;
	workspaceId: string;
	variantId: string;
	warehouseId: string;
	quantity: number;
}

interface VariantRow {
	id: string;
	productId: string;
	workspaceId: string;
	variantTypeId: string;
	name: string;
	sku: string;
	skuKey: string;
	position: number;
	sellingPrice: number;
	shippingCharged: number;
	updatedAt: Date;
	deletedAt: Date | null;
}

const WS1 = "01950000-0000-7000-8000-000000000001";
const WS_OTHER = "01950000-0000-7000-8000-000000000003";
const BRAND_1 = "01950000-0000-7000-8000-000000000101";
const BRAND_2 = "01950000-0000-7000-8000-000000000102";
const BRAND_OTHER = "01950000-0000-7000-8000-000000000103";
const PRODUCT_1 = "01950000-0000-7000-8000-000000000201";
const PRODUCT_2 = "01950000-0000-7000-8000-000000000202";
const PRODUCT_OTHER = "01950000-0000-7000-8000-000000000203";
const PRODUCT_DELETED = "01950000-0000-7000-8000-000000000204";
const VARIANT_1 = "01950000-0000-7000-8000-000000000301";
const VARIANT_2 = "01950000-0000-7000-8000-000000000302";
const VARIANT_3 = "01950000-0000-7000-8000-000000000303";
const VARIANT_OTHER = "01950000-0000-7000-8000-000000000304";
const VARIANT_DELETED = "01950000-0000-7000-8000-000000000305";
const VARIANT_TYPE = "01950000-0000-7000-8000-000000000401";
const WAREHOUSE_EAST = "01950000-0000-7000-8000-000000000501";
const WAREHOUSE_WEST = "01950000-0000-7000-8000-000000000502";
const WAREHOUSE_OTHER = "01950000-0000-7000-8000-000000000503";
const WAREHOUSE_DELETED = "01950000-0000-7000-8000-000000000504";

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
	const now = () => new Date(1_700_000_000_000 + seq++);

	const workspaces = [
		{ id: WS1, orgId: "org-1", createdById: "u-1", deletedAt: null },
		{ id: WS_OTHER, orgId: "org-2", createdById: "u-2", deletedAt: null },
	];
	const profiles = [
		{ userId: "u-1", accountType: "ORGANIZATION" as const, orgId: "org-1" },
		{ userId: "u-2", accountType: "ORGANIZATION" as const, orgId: "org-2" },
	];
	const members = [
		{ userId: "u-1", orgId: "org-1", role: "USER" as const },
		{ userId: "u-2", orgId: "org-2", role: "USER" as const },
	];

	const brands: BrandRow[] = [
		{ id: BRAND_1, workspaceId: WS1, name: "Acme" },
		{ id: BRAND_2, workspaceId: WS1, name: "Beta" },
		{ id: BRAND_OTHER, workspaceId: WS_OTHER, name: "Other" },
	];

	const products: ProductRow[] = [
		{
			id: PRODUCT_1,
			workspaceId: WS1,
			brandId: BRAND_1,
			name: "Running Shoe",
			asin: "B0AAA",
			fulfillment: "FBA",
			deletedAt: null,
		},
		{
			id: PRODUCT_2,
			workspaceId: WS1,
			brandId: BRAND_2,
			name: "Trail Boot",
			asin: "B0BBB",
			fulfillment: "WFS",
			deletedAt: null,
		},
		{
			id: PRODUCT_OTHER,
			workspaceId: WS_OTHER,
			brandId: BRAND_OTHER,
			name: "Other Product",
			asin: "B0OTH",
			fulfillment: "DROPSHIP",
			deletedAt: null,
		},
		{
			id: PRODUCT_DELETED,
			workspaceId: WS1,
			brandId: BRAND_1,
			name: "Deleted Product",
			asin: "B0DEL",
			fulfillment: "FBA",
			deletedAt: new Date(),
		},
	];

	const variantTypes = [{ id: VARIANT_TYPE, name: "Size" }];

	const warehouses: WarehouseRow[] = [
		{
			id: WAREHOUSE_EAST,
			workspaceId: WS1,
			name: "East",
			status: "ACTIVE",
			deletedAt: null,
		},
		{
			id: WAREHOUSE_WEST,
			workspaceId: WS1,
			name: "West",
			status: "INACTIVE",
			deletedAt: null,
		},
		{
			id: WAREHOUSE_OTHER,
			workspaceId: WS_OTHER,
			name: "Other WH",
			status: "ACTIVE",
			deletedAt: null,
		},
		{
			id: WAREHOUSE_DELETED,
			workspaceId: WS1,
			name: "Gone",
			status: "ACTIVE",
			deletedAt: new Date(),
		},
	];

	function makeVariant(
		id: string,
		productId: string,
		sku: string,
		position: number,
		sellingPrice = 0,
		shippingCharged = 0,
		workspaceId = WS1,
		deletedAt: Date | null = null,
	): VariantRow {
		return {
			id,
			productId,
			workspaceId,
			variantTypeId: VARIANT_TYPE,
			name: `${sku} name`,
			sku,
			skuKey: sku.toLowerCase(),
			position,
			sellingPrice,
			shippingCharged,
			updatedAt: now(),
			deletedAt,
		};
	}

	const variants: VariantRow[] = [
		makeVariant(VARIANT_1, PRODUCT_1, "SKU-A", 0, 2000, 500),
		makeVariant(VARIANT_2, PRODUCT_1, "SKU-B", 1, 1000),
		makeVariant(VARIANT_3, PRODUCT_2, "SKU-C", 0, 5000),
		makeVariant(VARIANT_OTHER, PRODUCT_OTHER, "SKU-OTHER", 0, 0, 0, WS_OTHER),
		makeVariant(
			VARIANT_DELETED,
			PRODUCT_1,
			"SKU-DELETED",
			2,
			9999,
			0,
			WS1,
			new Date(),
		),
	];

	const stockRows: StockRow[] = [
		{
			id: "stock-1",
			workspaceId: WS1,
			variantId: VARIANT_1,
			warehouseId: WAREHOUSE_EAST,
			quantity: 4,
		},
		{
			id: "stock-2",
			workspaceId: WS1,
			variantId: VARIANT_2,
			warehouseId: WAREHOUSE_WEST,
			quantity: 3,
		},
	];

	const findProduct = (id: string) => products.find((p) => p.id === id);

	function matchesContains(value: string | null, cond: { contains: string }) {
		if (value === null) return false;
		return ilikeContainsToRegExp(cond.contains).test(value);
	}

	function matchVariantWhere(
		v: VariantRow,
		where: {
			id?: string | { in: string[] };
			workspaceId?: string;
			deletedAt?: null;
			sku?: { contains: string; mode: "insensitive" };
			product?: {
				deletedAt?: null;
				brandId?: string;
				asin?: { contains: string; mode: "insensitive" };
				name?: { contains: string; mode: "insensitive" };
			};
		},
	): boolean {
		if (typeof where.id === "string" && v.id !== where.id) return false;
		if (typeof where.id === "object" && !where.id.in.includes(v.id))
			return false;
		if (where.workspaceId !== undefined && v.workspaceId !== where.workspaceId)
			return false;
		if (where.deletedAt === null && v.deletedAt !== null) return false;
		if (where.sku && !matchesContains(v.sku, where.sku)) return false;
		const product = findProduct(v.productId);
		if (where.product) {
			if (!product) return false;
			if (where.product.deletedAt === null && product.deletedAt !== null)
				return false;
			if (
				where.product.brandId !== undefined &&
				product.brandId !== where.product.brandId
			)
				return false;
			if (
				where.product.asin &&
				!matchesContains(product.asin, where.product.asin)
			)
				return false;
			if (
				where.product.name &&
				!matchesContains(product.name, where.product.name)
			)
				return false;
		}
		return true;
	}

	function hydrate(v: VariantRow) {
		const product = findProduct(v.productId);
		const brand = brands.find((b) => b.id === product?.brandId);
		const variantType = variantTypes.find((t) => t.id === v.variantTypeId);
		const stocks = stockRows
			.filter((s) => s.variantId === v.id)
			.map((s) => ({ warehouseId: s.warehouseId, quantity: s.quantity }));
		return {
			...v,
			product: product ? { ...product, brand: brand ?? null } : null,
			variantType: variantType ?? null,
			stocks,
		};
	}

	function sortVariants(
		rows: VariantRow[],
		orderBy: Array<Record<string, unknown>>,
	): VariantRow[] {
		return [...rows].sort((a, b) => {
			for (const clause of orderBy) {
				const [key, dir] = Object.entries(clause)[0] ?? [];
				if (!key || !dir) continue;
				let av: string | number = "";
				let bv: string | number = "";
				let direction: "asc" | "desc" = "asc";
				if (key === "product") {
					const nested = clause.product as { name?: "asc" | "desc" };
					if (nested.name === undefined) continue;
					direction = nested.name;
					av = findProduct(a.productId)?.name ?? "";
					bv = findProduct(b.productId)?.name ?? "";
				} else {
					direction = dir as "asc" | "desc";
					av = a[key as keyof VariantRow] as string | number;
					bv = b[key as keyof VariantRow] as string | number;
				}
				const cmp =
					typeof av === "number" && typeof bv === "number"
						? av - bv
						: String(av).localeCompare(String(bv));
				if (cmp !== 0) return direction === "asc" ? cmp : -cmp;
			}
			return 0;
		});
	}

	const dbObj = {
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
				orderBy,
				select,
			}: {
				where: {
					id?: { in: string[] };
					workspaceId?: string;
					deletedAt?: null;
				};
				orderBy?: Array<Record<string, "asc" | "desc">>;
				select?: Record<string, boolean>;
			}) => {
				let rows = warehouses.filter((w) => {
					if (where.id && !where.id.in.includes(w.id)) return false;
					if (
						where.workspaceId !== undefined &&
						w.workspaceId !== where.workspaceId
					)
						return false;
					if (where.deletedAt === null && w.deletedAt !== null) return false;
					return true;
				});
				if (orderBy) {
					rows = [...rows].sort((a, b) => {
						for (const clause of orderBy) {
							const [key, dir] = Object.entries(clause)[0] ?? [];
							if (!key || !dir) continue;
							const cmp = String(
								a[key as keyof WarehouseRow] ?? "",
							).localeCompare(String(b[key as keyof WarehouseRow] ?? ""));
							if (cmp !== 0) return dir === "asc" ? cmp : -cmp;
						}
						return 0;
					});
				}
				return rows.map((w) =>
					select ? { id: w.id, name: w.name } : { ...w },
				);
			},
		},
		product: {
			updateMany: async ({
				where,
				data,
			}: {
				where: { id: { in: string[] }; workspaceId: string; deletedAt: null };
				data: { fulfillment: ProductRow["fulfillment"] };
			}) => {
				let count = 0;
				for (const p of products) {
					if (!where.id.in.includes(p.id)) continue;
					if (p.workspaceId !== where.workspaceId) continue;
					if (where.deletedAt === null && p.deletedAt !== null) continue;
					p.fulfillment = data.fulfillment;
					count++;
				}
				return { count };
			},
		},
		stock: {
			createMany: async ({
				data,
				skipDuplicates,
			}: {
				data: Array<Omit<StockRow, "id">>;
				skipDuplicates?: boolean;
			}) => {
				let count = 0;
				for (const row of data) {
					const exists = stockRows.some(
						(s) =>
							s.variantId === row.variantId &&
							s.warehouseId === row.warehouseId,
					);
					if (exists && skipDuplicates) continue;
					stockRows.push({ id: `stock-new-${seq++}`, ...row });
					count++;
				}
				return { count };
			},
			updateMany: async ({
				where,
				data,
			}: {
				where: { variantId: { in: string[] }; warehouseId: string };
				data: { quantity: number };
			}) => {
				let count = 0;
				for (const s of stockRows) {
					if (!where.variantId.in.includes(s.variantId)) continue;
					if (s.warehouseId !== where.warehouseId) continue;
					s.quantity = data.quantity;
					count++;
				}
				return { count };
			},
		},
		variant: {
			findMany: async ({
				where,
				orderBy,
				skip = 0,
				take,
				select,
			}: {
				where: Parameters<typeof matchVariantWhere>[1];
				orderBy?: Array<Record<string, unknown>>;
				skip?: number;
				take?: number;
				select?: Record<string, boolean>;
			}) => {
				let rows = variants.filter((v) => matchVariantWhere(v, where));
				if (orderBy) rows = sortVariants(rows, orderBy);
				const sliced = rows.slice(
					skip,
					take === undefined ? undefined : skip + take,
				);
				if (select) {
					return sliced.map((v) => {
						const out: Record<string, unknown> = {};
						for (const key of Object.keys(select))
							out[key] = v[key as keyof VariantRow];
						return out;
					});
				}
				return sliced.map(hydrate);
			},
			count: async ({
				where,
			}: {
				where: Parameters<typeof matchVariantWhere>[1];
			}) => variants.filter((v) => matchVariantWhere(v, where)).length,
			findFirst: async ({
				where,
				include,
			}: {
				where: Parameters<typeof matchVariantWhere>[1];
				include?: Record<string, unknown>;
			}) => {
				const found = variants.find((v) => matchVariantWhere(v, where));
				if (!found) return null;
				return include ? hydrate(found) : { ...found };
			},
			updateMany: async ({
				where,
				data,
			}: {
				where: { id: { in: string[] }; workspaceId: string; deletedAt: null };
				data: { deletedAt: Date };
			}) => {
				let count = 0;
				for (const v of variants) {
					if (!where.id.in.includes(v.id)) continue;
					if (v.workspaceId !== where.workspaceId) continue;
					if (where.deletedAt === null && v.deletedAt !== null) continue;
					v.deletedAt = data.deletedAt;
					count++;
				}
				return { count };
			},
		},
		$transaction: async <T>(fn: (tx: never) => Promise<T>): Promise<T> => {
			const variantSnapshot = variants.map((v) => ({ ...v }));
			const productSnapshot = products.map((p) => ({ ...p }));
			const stockSnapshot = stockRows.map((s) => ({ ...s }));
			try {
				return await fn(dbObj as never);
			} catch (err) {
				variants.length = 0;
				variants.push(...variantSnapshot);
				products.length = 0;
				products.push(...productSnapshot);
				stockRows.length = 0;
				stockRows.push(...stockSnapshot);
				throw err;
			}
		},
	} as unknown as PrismaClient;

	return { db: dbObj, variants, products, stockRows };
}

const list = (
	db: PrismaClient,
	query: ReturnType<typeof inventoryListQuerySchema.parse>,
	workspaceId = WS1,
	userId = "u-1",
) => listInventoryRows(db, { userId, workspaceId, query });

describe("inventory service & routes", () => {
	it("returns 401 for unauthenticated requests on all 5 routes", async () => {
		const base =
			"/api/workspaces/01900000-0000-7000-8000-000000000001/inventory";
		const id = "01900000-0000-7000-8000-000000000002";

		expect((await request(app).get(base)).status).toBe(401);
		expect((await request(app).get(`${base}/export`)).status).toBe(401);
		expect(
			(await request(app).patch(`${base}/${id}`).send({ fulfillment: "FBA" }))
				.status,
		).toBe(401);
		expect(
			(
				await request(app)
					.post(`${base}/bulk/update`)
					.send({ ids: [id], fulfillment: "FBA" })
			).status,
		).toBe(401);
		expect(
			(
				await request(app)
					.post(`${base}/bulk/delete`)
					.send({ ids: [id] })
			).status,
		).toBe(401);
	});

	it("lists active variants with every non-deleted warehouse zero-filled", async () => {
		const { db } = makeInMemoryDb();
		const result = await list(db, inventoryListQuerySchema.parse({}));

		expect(result.items.map((row) => row.sku)).toEqual([
			"SKU-A",
			"SKU-B",
			"SKU-C",
		]);
		expect(result.total).toBe(3);
		expect(result.warehouses.map((w) => w.name)).toEqual(["East", "West"]);

		const first = result.items[0];
		expect(first?.productName).toBe("Running Shoe");
		expect(first?.brandName).toBe("Acme");
		expect(first?.asin).toBe("B0AAA");
		expect(first?.variantTypeName).toBe("Size");
		expect(first?.fulfillment).toBe("FBA");
		expect(first?.salesPrice).toBe(2500);
		expect(first?.stocks).toEqual({
			[WAREHOUSE_EAST]: 4,
			[WAREHOUSE_WEST]: 0,
		});
		expect(first?.totalStock).toBe(4);
		expect(first?.value).toBe(10_000);

		const second = result.items[1];
		expect(second?.stocks).toEqual({
			[WAREHOUSE_EAST]: 0,
			[WAREHOUSE_WEST]: 3,
		});
		expect(second?.value).toBe(3000);
	});

	it("filters by brand, ASIN, product name and SKU", async () => {
		const { db } = makeInMemoryDb();
		const skus = async (input: Record<string, string>) =>
			(await list(db, inventoryListQuerySchema.parse(input))).items.map(
				(row) => row.sku,
			);

		expect(await skus({ brandId: BRAND_2 })).toEqual(["SKU-C"]);
		expect(await skus({ asin: "B0AA" })).toEqual(["SKU-A", "SKU-B"]);
		expect(await skus({ productName: "trail" })).toEqual(["SKU-C"]);
		expect(await skus({ sku: "sku-b" })).toEqual(["SKU-B"]);
	});

	it("paginates and sorts by stored columns", async () => {
		const { db } = makeInMemoryDb();
		const page1 = await list(
			db,
			inventoryListQuerySchema.parse({ page: "1", pageSize: "2" }),
		);
		expect(page1.items.map((row) => row.sku)).toEqual(["SKU-A", "SKU-B"]);

		const page2 = await list(
			db,
			inventoryListQuerySchema.parse({ page: "2", pageSize: "2" }),
		);
		expect(page2.items.map((row) => row.sku)).toEqual(["SKU-C"]);

		const byPriceDesc = await list(
			db,
			inventoryListQuerySchema.parse({
				sortBy: "sellingPrice",
				sortOrder: "desc",
			}),
		);
		expect(byPriceDesc.items.map((row) => row.sku)).toEqual([
			"SKU-C",
			"SKU-A",
			"SKU-B",
		]);
	});

	it("hides workspaces the user cannot access", async () => {
		const { db } = makeInMemoryDb();
		await expect(
			list(db, inventoryListQuerySchema.parse({}), WS1, "u-2"),
		).rejects.toMatchObject({ status: 404 });
	});

	it("updates stock for existing and missing warehouse rows", async () => {
		const { db, stockRows } = makeInMemoryDb();
		const updated = await updateInventoryStock(db, {
			userId: "u-1",
			workspaceId: WS1,
			variantId: VARIANT_1,
			input: updateInventorySchema.parse({
				stocks: [
					{ warehouseId: WAREHOUSE_EAST, quantity: 6 },
					{ warehouseId: WAREHOUSE_WEST, quantity: 2 },
				],
			}),
		});

		expect(updated.stocks).toEqual({
			[WAREHOUSE_EAST]: 6,
			[WAREHOUSE_WEST]: 2,
		});
		expect(updated.totalStock).toBe(8);
		expect(updated.value).toBe(20_000);
		expect(stockRows.filter((s) => s.variantId === VARIANT_1)).toHaveLength(2);
	});

	it("updates the parent product fulfillment and returns the new value", async () => {
		const { db, products } = makeInMemoryDb();
		const updated = await updateInventoryStock(db, {
			userId: "u-1",
			workspaceId: WS1,
			variantId: VARIANT_1,
			input: updateInventorySchema.parse({ fulfillment: "WFS" }),
		});

		expect(updated.fulfillment).toBe("WFS");
		expect(products.find((p) => p.id === PRODUCT_1)?.fulfillment).toBe("WFS");
	});

	it("rejects a warehouse from another workspace", async () => {
		const { db } = makeInMemoryDb();
		await expect(
			updateInventoryStock(db, {
				userId: "u-1",
				workspaceId: WS1,
				variantId: VARIANT_1,
				input: updateInventorySchema.parse({
					stocks: [{ warehouseId: WAREHOUSE_OTHER, quantity: 1 }],
				}),
			}),
		).rejects.toMatchObject({ status: 404, message: "Warehouse not found" });
	});

	it("hides variants from another workspace or soft-deleted", async () => {
		const { db } = makeInMemoryDb();
		for (const variantId of [VARIANT_OTHER, VARIANT_DELETED]) {
			await expect(
				updateInventoryStock(db, {
					userId: "u-1",
					workspaceId: WS1,
					variantId,
					input: updateInventorySchema.parse({ fulfillment: "FBA" }),
				}),
			).rejects.toMatchObject({ status: 404 });
		}
	});

	it("bulk updates stock and fulfillment for the selected variants", async () => {
		const { db } = makeInMemoryDb();
		const result = await bulkUpdateInventory(db, {
			userId: "u-1",
			workspaceId: WS1,
			input: bulkUpdateInventorySchema.parse({
				ids: [VARIANT_1, VARIANT_2],
				fulfillment: "FBM",
				stocks: [{ warehouseId: WAREHOUSE_EAST, quantity: 5 }],
			}),
		});

		expect(result).toEqual({ updatedVariants: 2, updatedProducts: 1 });

		const { items } = await list(db, inventoryListQuerySchema.parse({}));
		expect(items[0]?.stocks[WAREHOUSE_EAST]).toBe(5);
		expect(items[1]?.stocks[WAREHOUSE_EAST]).toBe(5);
		expect(items[0]?.fulfillment).toBe("FBM");
	});

	it("bulk deletes by soft-deleting the selected variants", async () => {
		const { db, variants } = makeInMemoryDb();
		const result = await bulkDeleteInventory(db, {
			userId: "u-1",
			workspaceId: WS1,
			input: bulkDeleteInventorySchema.parse({ ids: [VARIANT_2] }),
		});

		expect(result).toEqual({ ids: [VARIANT_2] });
		expect(variants.find((v) => v.id === VARIANT_2)?.deletedAt).not.toBeNull();
		const { items } = await list(db, inventoryListQuerySchema.parse({}));
		expect(items.map((row) => row.sku)).toEqual(["SKU-A", "SKU-C"]);
	});

	it("exports a CSV with one column per warehouse", async () => {
		const { db } = makeInMemoryDb();
		const csv = await exportInventoryCsv(db, {
			userId: "u-1",
			workspaceId: WS1,
			query: inventoryFilterQuerySchema.parse({}),
		});

		const [header = "", firstRow = ""] = csv
			.replace(/^\uFEFF/, "")
			.split("\r\n");
		expect(header).toContain("East,West,Total Stock,Value");
		expect(firstRow).toContain("SKU-A");
		expect(firstRow).toContain(",4,0,4,100.00");
	});
});
