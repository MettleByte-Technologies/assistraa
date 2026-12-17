import {
	bulkDeleteMarginSchema,
	bulkUpdateMarginSchema,
	calculateVariantCosts,
	MARGIN_CSV_BOM,
	marginFilterQuerySchema,
	marginListQuerySchema,
	updateMarginCostsSchema,
} from "@workspace/shared";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app";
import type { PrismaClient } from "../../generated/prisma/client";
import {
	bulkDeleteMargin,
	bulkUpdateMargin,
	copyMarginVariant,
	exportMarginCsv,
	listMarginRows,
	updateMarginCosts,
} from "./margin.service";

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
	salesChannel: "AMAZON" | "SHOPIFY" | "WALMART";
	fulfillment: "DROPSHIP" | "FBA" | "FBM" | "WFS";
	deletedAt: Date | null;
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
	mapPrice: number | null;
	cogs: number;
	prepAndLabel: number;
	channelInbound: number;
	shippingCost: number;
	inboundWarehouse: number;
	otherCosts: number;
	imageAssetId: string | null;
	createdAt: Date;
	updatedAt: Date;
	deletedAt: Date | null;
}

const WS1 = "01950000-0000-7000-8000-000000000001";
const WS2 = "01950000-0000-7000-8000-000000000002";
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
const VARIANT_MISSING = "01950000-0000-7000-8000-000000000399";
const VARIANT_TYPE = "01950000-0000-7000-8000-000000000401";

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
		{ id: WS2, orgId: "org-1", createdById: "u-1", deletedAt: null },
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
			salesChannel: "AMAZON",
			fulfillment: "FBA",
			deletedAt: null,
		},
		{
			id: PRODUCT_2,
			workspaceId: WS1,
			brandId: BRAND_2,
			name: "Trail Boot",
			asin: "B0BBB",
			salesChannel: "SHOPIFY",
			fulfillment: "WFS",
			deletedAt: null,
		},
		{
			id: PRODUCT_OTHER,
			workspaceId: WS_OTHER,
			brandId: BRAND_OTHER,
			name: "Other Product",
			asin: "B0OTH",
			salesChannel: "WALMART",
			fulfillment: "DROPSHIP",
			deletedAt: null,
		},
		{
			id: PRODUCT_DELETED,
			workspaceId: WS1,
			brandId: BRAND_1,
			name: "Deleted Product",
			asin: "B0DEL",
			salesChannel: "AMAZON",
			fulfillment: "FBA",
			deletedAt: new Date(),
		},
	];

	function makeVariant(
		id: string,
		productId: string,
		sku: string,
		position: number,
		costs: Partial<VariantRow> = {},
		workspaceId = WS1,
		deletedAt: Date | null = null,
	): VariantRow {
		const ts = now();
		return {
			id,
			productId,
			workspaceId,
			variantTypeId: VARIANT_TYPE,
			name: `${sku} name`,
			sku,
			skuKey: sku.toLowerCase(),
			position,
			sellingPrice: 0,
			shippingCharged: 0,
			mapPrice: null,
			cogs: 0,
			prepAndLabel: 0,
			channelInbound: 0,
			shippingCost: 0,
			inboundWarehouse: 0,
			otherCosts: 0,
			imageAssetId: null,
			createdAt: ts,
			updatedAt: ts,
			deletedAt,
			...costs,
		};
	}

	const variants: VariantRow[] = [
		makeVariant(VARIANT_1, PRODUCT_1, "SKU-A", 0, {
			sellingPrice: 2000,
			shippingCharged: 500,
			mapPrice: 2500,
			cogs: 1000,
			prepAndLabel: 100,
			channelInbound: 200,
			shippingCost: 300,
			inboundWarehouse: 400,
			otherCosts: 50,
		}),
		makeVariant(VARIANT_2, PRODUCT_1, "SKU-B", 1, {
			sellingPrice: 1000,
			cogs: 300,
		}),
		makeVariant(VARIANT_3, PRODUCT_2, "SKU-C", 0, {
			sellingPrice: 5000,
			cogs: 1000,
		}),
		makeVariant(VARIANT_OTHER, PRODUCT_OTHER, "SKU-OTHER", 0, {}, WS_OTHER),
		makeVariant(
			VARIANT_DELETED,
			PRODUCT_1,
			"SKU-DELETED",
			2,
			{
				sellingPrice: 9999,
			},
			WS1,
			new Date(),
		),
	];

	function findProduct(id: string): ProductRow | undefined {
		return products.find((p) => p.id === id);
	}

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
			cogs?: number;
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
		if (where.cogs !== undefined && v.cogs !== where.cogs) return false;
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
		return {
			...v,
			product: product ? { ...product, brand: brand ?? null } : null,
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
		brand: {
			findFirst: async ({
				where,
			}: {
				where: { id: string; workspaceId: string };
			}) =>
				brands.find(
					(b) => b.id === where.id && b.workspaceId === where.workspaceId,
				) ?? null,
		},
		product: {
			updateMany: async ({
				where,
				data,
			}: {
				where: { id: { in: string[] }; workspaceId: string; deletedAt: null };
				data: { brandId: string };
			}) => {
				let count = 0;
				for (const p of products) {
					if (!where.id.in.includes(p.id)) continue;
					if (p.workspaceId !== where.workspaceId) continue;
					if (where.deletedAt === null && p.deletedAt !== null) continue;
					p.brandId = data.brandId;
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
			update: async ({
				where,
				data,
				include,
			}: {
				where: { id: string };
				data: Partial<VariantRow>;
				include?: Record<string, unknown>;
			}) => {
				const row = variants.find((v) => v.id === where.id);
				if (!row) throw new Error("Not found");
				Object.assign(row, data, { updatedAt: now() });
				return include ? hydrate(row) : { ...row };
			},
			updateMany: async ({
				where,
				data,
			}: {
				where: { id: { in: string[] }; workspaceId: string; deletedAt: null };
				data: Partial<VariantRow>;
			}) => {
				let count = 0;
				for (const v of variants) {
					if (!where.id.in.includes(v.id)) continue;
					if (v.workspaceId !== where.workspaceId) continue;
					if (where.deletedAt === null && v.deletedAt !== null) continue;
					Object.assign(v, data);
					count++;
				}
				return { count };
			},
			aggregate: async ({
				where,
			}: {
				where: { productId: string };
				_max: { position: true };
			}) => {
				const positions = variants
					.filter((v) => v.productId === where.productId)
					.map((v) => v.position);
				return {
					_max: {
						position: positions.length > 0 ? Math.max(...positions) : null,
					},
				};
			},
			create: async ({
				data,
				include,
			}: {
				data: Omit<VariantRow, "id" | "createdAt" | "updatedAt" | "deletedAt">;
				include?: Record<string, unknown>;
			}) => {
				const ts = now();
				const row: VariantRow = {
					...data,
					id: `v-new-${seq++}`,
					createdAt: ts,
					updatedAt: ts,
					deletedAt: null,
				};
				variants.push(row);
				return include ? hydrate(row) : { ...row };
			},
		},
		$transaction: async <T>(fn: (tx: never) => Promise<T>): Promise<T> => {
			const variantSnapshot = variants.map((v) => ({ ...v }));
			const productSnapshot = products.map((p) => ({ ...p }));
			try {
				return await fn(dbObj as never);
			} catch (err) {
				variants.length = 0;
				variants.push(...variantSnapshot);
				products.length = 0;
				products.push(...productSnapshot);
				throw err;
			}
		},
	} as unknown as PrismaClient;

	return { db: dbObj, variants, products };
}

const list = (
	db: PrismaClient,
	query: ReturnType<typeof marginListQuerySchema.parse>,
	workspaceId = WS1,
	userId = "u-1",
) => listMarginRows(db, { userId, workspaceId, query });

describe("margin service & routes", () => {
	it("returns 401 for unauthenticated requests on all 6 routes", async () => {
		const base = "/api/workspaces/01900000-0000-7000-8000-000000000001/margin";
		const id = "01900000-0000-7000-8000-000000000002";

		expect((await request(app).get(base)).status).toBe(401);
		expect((await request(app).get(`${base}/export`)).status).toBe(401);
		expect(
			(await request(app).patch(`${base}/${id}`).send({ cogs: 1 })).status,
		).toBe(401);
		expect(
			(
				await request(app)
					.post(`${base}/bulk/update`)
					.send({ ids: [id], sellingPrice: 1 })
			).status,
		).toBe(401);
		expect(
			(
				await request(app)
					.post(`${base}/bulk/delete`)
					.send({ ids: [id] })
			).status,
		).toBe(401);
		expect((await request(app).post(`${base}/${id}/copy`)).status).toBe(401);
	});

	it("lists only active variants of active products in the workspace", async () => {
		const { db } = makeInMemoryDb();
		const result = await list(db, marginListQuerySchema.parse({}));

		expect(result.items.map((row) => row.sku)).toEqual([
			"SKU-A",
			"SKU-B",
			"SKU-C",
		]);
		expect(result.total).toBe(3);
		expect(result.page).toBe(1);
		expect(result.pageSize).toBe(20);
		const first = result.items[0];
		expect(first?.productName).toBe("Running Shoe");
		expect(first?.brandName).toBe("Acme");
		expect(first?.fulfillment).toBe("FBA");
		expect(first?.channel).toBe("AMAZON");
	});

	it("computes margin values with the product channel fee", async () => {
		const { db } = makeInMemoryDb();
		const { items } = await list(db, marginListQuerySchema.parse({}));

		const amazon = calculateVariantCosts({
			channel: "AMAZON",
			sellingPrice: 2000,
			shippingCharged: 500,
			cogs: 1000,
			prepAndLabel: 100,
			channelInbound: 200,
			shippingCost: 300,
			inboundWarehouse: 400,
			otherCosts: 50,
		});
		expect(items.find((row) => row.sku === "SKU-A")).toMatchObject({
			salesPrice: amazon.salesPrice,
			sellerFee: amazon.sellerFee,
			totalCosts: amazon.totalCosts,
			marginAmount: amazon.marginAmount,
			marginPercent: amazon.marginPercent,
		});

		const shopify = items.find((row) => row.sku === "SKU-C");
		expect(shopify?.sellerFee).toBe(200);
	});

	it("filters by brand, ASIN, product name, SKU and exact COGS", async () => {
		const { db } = makeInMemoryDb();
		const skus = async (input: Record<string, string>) =>
			(await list(db, marginListQuerySchema.parse(input))).items.map(
				(row) => row.sku,
			);

		expect(await skus({ brandId: BRAND_2 })).toEqual(["SKU-C"]);
		expect(await skus({ asin: "B0AA" })).toEqual(["SKU-A", "SKU-B"]);
		expect(await skus({ productName: "trail" })).toEqual(["SKU-C"]);
		expect(await skus({ sku: "sku-b" })).toEqual(["SKU-B"]);
		expect(await skus({ cogs: "300" })).toEqual(["SKU-B"]);
	});

	it("paginates and sorts by stored columns", async () => {
		const { db } = makeInMemoryDb();
		const page1 = await list(
			db,
			marginListQuerySchema.parse({ page: "1", pageSize: "2" }),
		);
		expect(page1.items.map((row) => row.sku)).toEqual(["SKU-A", "SKU-B"]);

		const page2 = await list(
			db,
			marginListQuerySchema.parse({ page: "2", pageSize: "2" }),
		);
		expect(page2.items.map((row) => row.sku)).toEqual(["SKU-C"]);

		const byPriceDesc = await list(
			db,
			marginListQuerySchema.parse({
				sortBy: "sellingPrice",
				sortOrder: "desc",
			}),
		);
		expect(byPriceDesc.items.map((row) => row.sku)).toEqual([
			"SKU-C",
			"SKU-A",
			"SKU-B",
		]);

		const byProductName = await list(
			db,
			marginListQuerySchema.parse({ sortBy: "productName" }),
		);
		expect(byProductName.items.map((row) => row.productName)).toEqual([
			"Running Shoe",
			"Running Shoe",
			"Trail Boot",
		]);
	});

	it("hides workspaces the user cannot access", async () => {
		const { db } = makeInMemoryDb();
		await expect(
			list(db, marginListQuerySchema.parse({}), WS1, "u-2"),
		).rejects.toMatchObject({ status: 404 });
	});

	it("updates only the provided cost fields and returns the recomputed row", async () => {
		const { db } = makeInMemoryDb();
		const updated = await updateMarginCosts(db, {
			userId: "u-1",
			workspaceId: WS1,
			variantId: VARIANT_1,
			input: updateMarginCostsSchema.parse({ cogs: 500, mapPrice: null }),
		});

		expect(updated.cogs).toBe(500);
		expect(updated.mapPrice).toBeNull();
		expect(updated.sellingPrice).toBe(2000);
		expect(updated.sellerFee).toBe(375);
		expect(updated.marginAmount).toBe(
			2500 - (500 + 100 + 200 + 300 + 400 + 50 + 375),
		);
	});

	it("hides variants from another workspace or soft-deleted", async () => {
		const { db } = makeInMemoryDb();
		for (const variantId of [VARIANT_OTHER, VARIANT_DELETED]) {
			await expect(
				updateMarginCosts(db, {
					userId: "u-1",
					workspaceId: WS1,
					variantId,
					input: updateMarginCostsSchema.parse({ cogs: 1 }),
				}),
			).rejects.toMatchObject({ status: 404 });
		}
	});

	it("bulk updates selling price and the parent product brand", async () => {
		const { db, products } = makeInMemoryDb();
		const result = await bulkUpdateMargin(db, {
			userId: "u-1",
			workspaceId: WS1,
			input: bulkUpdateMarginSchema.parse({
				ids: [VARIANT_1, VARIANT_2],
				sellingPrice: 999,
				brandId: BRAND_2,
			}),
		});

		expect(result).toEqual({ updatedVariants: 2, updatedProducts: 1 });
		expect(products.find((p) => p.id === PRODUCT_1)?.brandId).toBe(BRAND_2);
		const brandNames = new Set(
			(await list(db, marginListQuerySchema.parse({}))).items.map(
				(row) => row.brandName,
			),
		);
		expect(brandNames.has("Acme")).toBe(false);
	});

	it("rejects unknown bulk ids and brands outside the workspace", async () => {
		const { db } = makeInMemoryDb();
		await expect(
			bulkUpdateMargin(db, {
				userId: "u-1",
				workspaceId: WS1,
				input: bulkUpdateMarginSchema.parse({
					ids: [VARIANT_1, VARIANT_MISSING],
					sellingPrice: 1,
				}),
			}),
		).rejects.toMatchObject({ status: 404 });

		await expect(
			bulkUpdateMargin(db, {
				userId: "u-1",
				workspaceId: WS1,
				input: bulkUpdateMarginSchema.parse({
					ids: [VARIANT_1],
					brandId: BRAND_OTHER,
				}),
			}),
		).rejects.toMatchObject({ status: 400 });
	});

	it("soft deletes only the listed variants", async () => {
		const { db, variants } = makeInMemoryDb();
		const result = await bulkDeleteMargin(db, {
			userId: "u-1",
			workspaceId: WS1,
			input: bulkDeleteMarginSchema.parse({ ids: [VARIANT_1] }),
		});

		expect(result).toEqual({ ids: [VARIANT_1] });
		expect(variants.find((v) => v.id === VARIANT_1)?.deletedAt).not.toBeNull();
		expect(variants.find((v) => v.id === VARIANT_2)?.deletedAt).toBeNull();

		await expect(
			bulkDeleteMargin(db, {
				userId: "u-1",
				workspaceId: WS1,
				input: bulkDeleteMarginSchema.parse({ ids: [VARIANT_OTHER] }),
			}),
		).rejects.toMatchObject({ status: 404 });
	});

	it("copies a variant with -COPY sku suffixes and the next position", async () => {
		const { db, variants } = makeInMemoryDb();
		const firstCopy = await copyMarginVariant(db, {
			userId: "u-1",
			workspaceId: WS1,
			variantId: VARIANT_1,
		});
		expect(firstCopy.sku).toBe("SKU-A-COPY");
		expect(firstCopy.cogs).toBe(1000);
		expect(firstCopy.mapPrice).toBe(2500);

		const secondCopy = await copyMarginVariant(db, {
			userId: "u-1",
			workspaceId: WS1,
			variantId: VARIANT_1,
		});
		expect(secondCopy.sku).toBe("SKU-A-COPY-2");

		const copies = variants.filter((v) => v.sku.startsWith("SKU-A-COPY"));
		expect(copies.map((v) => v.position).sort()).toEqual([3, 4]);
	});

	it("exports filtered rows as CSV with a BOM and header", async () => {
		const { db } = makeInMemoryDb();
		const csv = await exportMarginCsv(db, {
			userId: "u-1",
			workspaceId: WS1,
			query: marginFilterQuerySchema.parse({ brandId: BRAND_2 }),
		});

		expect(csv.startsWith(MARGIN_CSV_BOM)).toBe(true);
		const lines = csv.split("\r\n").filter(Boolean);
		expect(lines).toHaveLength(2);
		expect(lines[0]).toContain("Brand");
		expect(lines[0]).toContain("Margin %");
		expect(lines[1]).toContain("SKU-C");
	});
});
