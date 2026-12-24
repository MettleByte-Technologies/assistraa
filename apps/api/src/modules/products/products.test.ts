import {
	bulkDeleteProductsSchema,
	type CreateProductInput,
	createProductSchema,
	MAX_MONEY_CENTS,
	MAX_PRODUCT_BULK_IDS,
	updateProductSchema,
} from "@workspace/shared";
import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app";
import { Prisma, type PrismaClient } from "../../generated/prisma/client";
import { createFakeImageStorageRegistry } from "../../lib/storage/storage-registry";
import { errorHandler } from "../../middlewares/error-handler";
import { createProductsRoutes } from "./products.routes";
import {
	bulkDeleteProducts,
	copyProduct as copyProductSvc,
	createProduct as createProductSvc,
	deleteProduct,
	getProduct as getProductSvc,
	listProductSkus,
	listProducts as listProductsSvc,
	updateProduct as updateProductSvc,
} from "./products.service";

const { registry: storageRegistry } = createFakeImageStorageRegistry();

const listProducts = (
	db: PrismaClient,
	p: Omit<Parameters<typeof listProductsSvc>[1], "storageRegistry">,
) => listProductsSvc(db, { ...p, storageRegistry });
const getProduct = (
	db: PrismaClient,
	p: Omit<Parameters<typeof getProductSvc>[1], "storageRegistry">,
) => getProductSvc(db, { ...p, storageRegistry });
const createProduct = (
	db: PrismaClient,
	p: Omit<Parameters<typeof createProductSvc>[1], "storageRegistry">,
) => createProductSvc(db, { ...p, storageRegistry });
const updateProduct = (
	db: PrismaClient,
	p: Omit<Parameters<typeof updateProductSvc>[1], "storageRegistry">,
) => updateProductSvc(db, { ...p, storageRegistry });
const copyProduct = (
	db: PrismaClient,
	p: Omit<Parameters<typeof copyProductSvc>[1], "storageRegistry">,
) => copyProductSvc(db, { ...p, storageRegistry });

interface ProductRow {
	id: string;
	workspaceId: string;
	brandId: string;
	productCategoryId: string;
	name: string;
	upc: string | null;
	asin: string | null;
	salesChannel: "AMAZON" | "SHOPIFY" | "WALMART";
	fulfillment: "DROPSHIP" | "FBA" | "FBM" | "WFS";
	links: string[];
	description: string | null;
	imageAssetId: string | null;
	createdById: string;
	createdAt: Date;
	updatedAt: Date;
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
const BRAND1 = "01950000-0000-7000-8000-000000000101";
const BRAND2 = "01950000-0000-7000-8000-000000000102";
const BRAND_OTHER = "01950000-0000-7000-8000-000000000103";
const CAT1 = "01950000-0000-7000-8000-000000000201";
const CAT_OTHER = "01950000-0000-7000-8000-000000000202";
const VTYPE1 = "01950000-0000-7000-8000-000000000301";
const VTYPE2 = "01950000-0000-7000-8000-000000000302";
const VTYPE_OTHER = "01950000-0000-7000-8000-000000000303";

function makeInMemoryDb(options?: {
	failOnVariantCreateMany?: boolean;
	failOnFaqCreateMany?: boolean;
}) {
	let seq = 1;
	const mediaAssets: Array<{
		id: string;
		workspaceId: string;
		provider: string;
		storageKey: string;
		width: number | null;
		height: number | null;
		deletedAt: Date | null;
	}> = [];
	const products: ProductRow[] = [];
	const variants: VariantRow[] = [];
	const warehouses: Array<{
		id: string;
		workspaceId: string;
		status: "ACTIVE" | "INACTIVE";
		deletedAt: Date | null;
	}> = [];
	const stocks: Array<{
		workspaceId: string;
		variantId: string;
		warehouseId: string;
		quantity: number;
	}> = [];
	const productFaqs: Array<{
		id: string;
		productId: string;
		question: string;
		answer: string;
		position: number;
		createdAt: Date;
		updatedAt: Date;
	}> = [];
	const productContents: Array<{
		productId: string;
		title: string | null;
		subtitle: string | null;
		about: string | null;
		description: string | null;
		aplusContent: string | null;
		keywords: string[];
		updatedAt: Date;
	}> = [];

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
	const brands = [
		{ id: BRAND1, workspaceId: WS1, name: "Acme" },
		{ id: BRAND2, workspaceId: WS1, name: "Beta" },
		{ id: BRAND_OTHER, workspaceId: WS_OTHER, name: "OtherBrand" },
	];
	const productCategories = [
		{ id: CAT1, workspaceId: WS1, name: "Electronics" },
		{ id: CAT_OTHER, workspaceId: WS_OTHER, name: "Home" },
	];
	const variantTypes = [
		{ id: VTYPE1, workspaceId: WS1, name: "Size" },
		{ id: VTYPE2, workspaceId: WS1, name: "Color" },
		{ id: VTYPE_OTHER, workspaceId: WS_OTHER, name: "Material" },
	];

	function nextUuid() {
		const hex = (seq++).toString(16).padStart(12, "0");
		return `01950000-0000-7000-8000-${hex}`;
	}

	function checkActiveSkuUnique(
		workspaceId: string,
		skuKey: string,
		excludeVariantId?: string,
	) {
		const dup = variants.find(
			(v) =>
				v.workspaceId === workspaceId &&
				v.skuKey === skuKey &&
				v.deletedAt === null &&
				v.id !== excludeVariantId,
		);
		if (dup) {
			throw new Prisma.PrismaClientKnownRequestError(
				"Unique constraint failed on variant_workspaceId_skuKey_active_key",
				{ code: "P2002", clientVersion: "7.10.1" },
			);
		}
	}

	function matchProductWhere(
		row: ProductRow,
		where: Record<string, unknown>,
	): boolean {
		if (where.id !== undefined) {
			if (typeof where.id === "string") {
				if (row.id !== where.id) return false;
			} else if (typeof where.id === "object" && where.id !== null) {
				const idFilter = where.id as { in?: string[]; notIn?: string[] };
				if (idFilter.in && !idFilter.in.includes(row.id)) return false;
				if (idFilter.notIn?.includes(row.id)) return false;
			}
		}
		if (
			where.workspaceId !== undefined &&
			row.workspaceId !== where.workspaceId
		)
			return false;
		if (where.deletedAt === null && row.deletedAt !== null) return false;
		if (where.brandId !== undefined && row.brandId !== where.brandId)
			return false;
		if (
			where.fulfillment !== undefined &&
			row.fulfillment !== where.fulfillment
		)
			return false;
		if (
			where.variants &&
			typeof where.variants === "object" &&
			"some" in where.variants
		) {
			const some = (
				where.variants as {
					some: {
						workspaceId?: string;
						skuKey?: string;
						sku?: { contains: string; mode: "insensitive" };
						deletedAt?: null;
					};
				}
			).some;
			const skuTerm = some.sku?.contains
				? some.sku.contains.replace(/\\([%_\\])/g, "$1").toLowerCase()
				: undefined;
			const hasMatch = variants.some(
				(v) =>
					v.productId === row.id &&
					(some.workspaceId === undefined ||
						v.workspaceId === some.workspaceId) &&
					(some.deletedAt !== null || v.deletedAt === null) &&
					(some.skuKey === undefined || v.skuKey === some.skuKey) &&
					(skuTerm === undefined || v.sku.toLowerCase().includes(skuTerm)),
			);
			if (!hasMatch) return false;
		}
		if (
			where.name &&
			typeof where.name === "object" &&
			"contains" in where.name
		) {
			const term = (where.name as { contains: string }).contains
				.replace(/\\([%_\\])/g, "$1")
				.toLowerCase();
			if (!row.name.toLowerCase().includes(term)) return false;
		}
		if (
			where.asin &&
			typeof where.asin === "object" &&
			"contains" in where.asin
		) {
			const term = (where.asin as { contains: string }).contains
				.replace(/\\([%_\\])/g, "$1")
				.toLowerCase();
			if (!row.asin?.toLowerCase().includes(term)) return false;
		}
		if (where.upc && typeof where.upc === "object" && "contains" in where.upc) {
			const term = (where.upc as { contains: string }).contains
				.replace(/\\([%_\\])/g, "$1")
				.toLowerCase();
			if (!row.upc?.toLowerCase().includes(term)) return false;
		}
		if (
			where.brand &&
			typeof where.brand === "object" &&
			"name" in where.brand
		) {
			const term = (where.brand as { name: { contains: string } }).name.contains
				.replace(/\\([%_\\])/g, "$1")
				.toLowerCase();
			const brand = brands.find((b) => b.id === row.brandId);
			if (!brand?.name.toLowerCase().includes(term)) return false;
		}
		if (Array.isArray(where.OR)) {
			const anyMatch = (where.OR as Array<Record<string, unknown>>).some(
				(clause) => matchProductWhere(row, clause),
			);
			if (!anyMatch) return false;
		}
		return true;
	}

	function hydrateProduct(
		row: ProductRow,
		include?: Record<string, unknown>,
	): unknown {
		const result: Record<string, unknown> = { ...row };
		if (!include) return result;

		if (include.brand) {
			const b = brands.find((x) => x.id === row.brandId);
			result.brand = b ? { id: b.id, name: b.name } : null;
		}
		if (include.productCategory) {
			const c = productCategories.find((x) => x.id === row.productCategoryId);
			result.productCategory = c ? { id: c.id, name: c.name } : null;
		}
		if (include.imageAsset) {
			result.imageAsset =
				mediaAssets.find((m) => m.id === row.imageAssetId) ?? null;
		}
		if (include.variants) {
			const vInclude = include.variants as {
				where?: { deletedAt?: null };
				orderBy?: { position?: "asc" | "desc" };
				include?: { variantType?: unknown; imageAsset?: unknown };
				select?: Record<string, boolean>;
			};
			let pVariants = variants.filter((v) => v.productId === row.id);
			if (vInclude.where?.deletedAt === null) {
				pVariants = pVariants.filter((v) => v.deletedAt === null);
			}
			pVariants.sort((a, b) => a.position - b.position);
			result.variants = pVariants.map((v) => {
				if (vInclude.select) {
					const picked: Record<string, unknown> = {};
					for (const k of Object.keys(vInclude.select)) {
						if (vInclude.select[k]) picked[k] = v[k as keyof VariantRow];
					}
					return picked;
				}
				const out: Record<string, unknown> = { ...v };
				if (vInclude.include?.variantType) {
					const vt = variantTypes.find((x) => x.id === v.variantTypeId);
					out.variantType = vt ? { id: vt.id, name: vt.name } : null;
				}
				if (vInclude.include?.imageAsset) {
					out.imageAsset =
						mediaAssets.find((m) => m.id === v.imageAssetId) ?? null;
				}
				return out;
			});
		}
		if (include.faqs) {
			result.faqs = productFaqs
				.filter((f) => f.productId === row.id)
				.sort((a, b) => a.position - b.position)
				.map((f) => ({ id: f.id, question: f.question, answer: f.answer }));
		}
		if (include.content) {
			result.content =
				productContents.find((c) => c.productId === row.id) ?? null;
		}
		return result;
	}

	const dbObj = {
		_products: products,
		_variants: variants,
		_productFaqs: productFaqs,
		_productContents: productContents,
		_mediaAssets: mediaAssets,
		productContent: {
			create: async (args: {
				data: {
					productId: string;
					title: string | null;
					subtitle: string | null;
					about: string | null;
					description: string | null;
					aplusContent: string | null;
					keywords: string[];
				};
			}) => {
				const row = { ...args.data, updatedAt: new Date() };
				productContents.push(row);
				return { ...row };
			},
			upsert: async (args: {
				where: { productId: string };
				create: {
					productId: string;
					title: string | null;
					subtitle: string | null;
					about: string | null;
					description: string | null;
					aplusContent: string | null;
					keywords: string[];
				};
				update: {
					title: string | null;
					subtitle: string | null;
					about: string | null;
					description: string | null;
					aplusContent: string | null;
					keywords: string[];
				};
			}) => {
				const idx = productContents.findIndex(
					(c) => c.productId === args.where.productId,
				);
				if (idx === -1) {
					const row = { ...args.create, updatedAt: new Date() };
					productContents.push(row);
					return { ...row };
				}
				const updated = {
					productId: args.where.productId,
					...args.update,
					updatedAt: new Date(),
				};
				productContents[idx] = updated;
				return { ...updated };
			},
		},
		productFaq: {
			createMany: async (args: {
				data: Array<{
					productId: string;
					question: string;
					answer: string;
					position: number;
				}>;
			}) => {
				if (options?.failOnFaqCreateMany) {
					throw new Error("Simulated FAQ insert failure");
				}
				const now = new Date();
				for (const item of args.data) {
					productFaqs.push({
						...item,
						id: nextUuid(),
						createdAt: now,
						updatedAt: now,
					});
				}
				return { count: args.data.length };
			},
			deleteMany: async (args: { where: { productId: string } }) => {
				let count = 0;
				for (let i = productFaqs.length - 1; i >= 0; i--) {
					if (productFaqs[i]?.productId === args.where.productId) {
						productFaqs.splice(i, 1);
						count++;
					}
				}
				return { count };
			},
		},
		mediaAsset: {
			findMany: async ({
				where,
			}: {
				where: {
					id: { in: string[] };
					workspaceId: string;
					deletedAt: null;
				};
			}) =>
				mediaAssets.filter(
					(m) =>
						where.id.in.includes(m.id) &&
						m.workspaceId === where.workspaceId &&
						m.deletedAt === null,
				),
		},
		user: {
			findUnique: async () => null,
		},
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
		workspaceMember: {
			findUnique: async () => null,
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
		productCategory: {
			findFirst: async ({
				where,
			}: {
				where: { id: string; workspaceId: string };
			}) =>
				productCategories.find(
					(c) => c.id === where.id && c.workspaceId === where.workspaceId,
				) ?? null,
		},
		variantType: {
			findMany: async ({
				where,
			}: {
				where: { id: { in: string[] }; workspaceId: string };
			}) =>
				variantTypes.filter(
					(vt) =>
						where.id.in.includes(vt.id) && vt.workspaceId === where.workspaceId,
				),
		},
		$queryRaw: async () => [],
		$transaction: async <T>(fn: (tx: never) => Promise<T>): Promise<T> => {
			const productSnapshot = products.map((p) => ({ ...p }));
			const variantSnapshot = variants.map((v) => ({ ...v }));
			const faqSnapshot = productFaqs.map((f) => ({ ...f }));
			const contentSnapshot = productContents.map((c) => ({
				...c,
				keywords: [...c.keywords],
			}));
			try {
				return await fn(dbObj as never);
			} catch (err) {
				products.length = 0;
				products.push(...productSnapshot);
				variants.length = 0;
				variants.push(...variantSnapshot);
				productFaqs.length = 0;
				productFaqs.push(...faqSnapshot);
				productContents.length = 0;
				productContents.push(...contentSnapshot);
				throw err;
			}
		},
		product: {
			findMany: async (args: {
				where: Record<string, unknown>;
				orderBy?: Array<Record<string, "asc" | "desc">>;
				skip?: number;
				take?: number;
				include?: Record<string, unknown>;
			}) => {
				let filtered = products.filter((p) => matchProductWhere(p, args.where));
				if (args.orderBy) {
					filtered = [...filtered].sort((a, b) => {
						for (const clause of args.orderBy ?? []) {
							const [key, dir] = Object.entries(clause)[0] ?? [];
							if (!key || !dir) continue;
							const av = a[key as keyof ProductRow];
							const bv = b[key as keyof ProductRow];
							let cmp = 0;
							if (av instanceof Date && bv instanceof Date) {
								cmp = av.getTime() - bv.getTime();
							} else if (typeof av === "string" && typeof bv === "string") {
								cmp = av.localeCompare(bv);
							}
							if (cmp !== 0) return dir === "asc" ? cmp : -cmp;
						}
						return 0;
					});
				}
				const skip = args.skip ?? 0;
				const take = args.take ?? filtered.length;
				return filtered
					.slice(skip, skip + take)
					.map((p) => hydrateProduct(p, args.include));
			},
			count: async (args: { where: Record<string, unknown> }) =>
				products.filter((p) => matchProductWhere(p, args.where)).length,
			findFirst: async (args: {
				where: Record<string, unknown>;
				include?: Record<string, unknown>;
			}) => {
				const found = products.find((p) => matchProductWhere(p, args.where));
				return found ? hydrateProduct(found, args.include) : null;
			},
			findUniqueOrThrow: async (args: {
				where: { id: string };
				include?: Record<string, unknown>;
			}) => {
				const found = products.find((p) => p.id === args.where.id);
				if (!found) throw new Error("Not found");
				return hydrateProduct(found, args.include);
			},
			create: async (args: {
				data: Omit<ProductRow, "id" | "createdAt" | "updatedAt" | "deletedAt">;
			}) => {
				const now = new Date(Date.now() + seq);
				const row: ProductRow = {
					...args.data,
					id: nextUuid(),
					createdAt: now,
					updatedAt: now,
					deletedAt: null,
				};
				products.push(row);
				return { ...row };
			},
			update: async (args: {
				where: { id: string };
				data: Partial<ProductRow>;
			}) => {
				const idx = products.findIndex((p) => p.id === args.where.id);
				if (idx === -1) throw new Error("Not found");
				const existing = products[idx] as ProductRow;
				const updated: ProductRow = {
					...existing,
					...args.data,
					updatedAt: new Date(Date.now() + seq),
				};
				products[idx] = updated;
				return { ...updated };
			},
			updateMany: async (args: {
				where: {
					id?: { in: string[] };
					workspaceId?: string;
					deletedAt?: null;
				};
				data: Partial<ProductRow>;
			}) => {
				let count = 0;
				for (let i = 0; i < products.length; i++) {
					const p = products[i] as ProductRow;
					if (args.where.id && !args.where.id.in.includes(p.id)) continue;
					if (
						args.where.workspaceId !== undefined &&
						p.workspaceId !== args.where.workspaceId
					)
						continue;
					if (args.where.deletedAt === null && p.deletedAt !== null) continue;
					products[i] = {
						...p,
						...args.data,
						updatedAt: new Date(Date.now() + seq),
					};
					count++;
				}
				return { count };
			},
		},
		variant: {
			findMany: async (args: {
				where: {
					workspaceId?: string;
					productId?: string;
					deletedAt?: null;
					product?: { deletedAt?: null };
					sku?: { contains: string; mode: "insensitive" };
				};
				orderBy?: { sku?: "asc" | "desc" };
				take?: number;
				select?: Record<string, boolean>;
			}) => {
				let filtered = variants.filter((v) => {
					if (
						args.where.workspaceId !== undefined &&
						v.workspaceId !== args.where.workspaceId
					)
						return false;
					if (
						args.where.productId !== undefined &&
						v.productId !== args.where.productId
					)
						return false;
					if (args.where.deletedAt === null && v.deletedAt !== null)
						return false;
					if (args.where.product?.deletedAt === null) {
						const parent = products.find((p) => p.id === v.productId);
						if (!parent || parent.deletedAt !== null) return false;
					}
					if (args.where.sku?.contains) {
						const term = args.where.sku.contains
							.replace(/\\([%_\\])/g, "$1")
							.toLowerCase();
						if (!v.sku.toLowerCase().includes(term)) return false;
					}
					return true;
				});
				if (args.orderBy?.sku) {
					filtered = [...filtered].sort((a, b) => a.sku.localeCompare(b.sku));
				}
				if (args.take !== undefined) {
					filtered = filtered.slice(0, args.take);
				}
				return filtered.map((v) => {
					if (args.select) {
						const picked: Record<string, unknown> = {};
						for (const k of Object.keys(args.select)) {
							if (args.select[k]) picked[k] = v[k as keyof VariantRow];
						}
						return picked;
					}
					return { ...v };
				});
			},
			findFirst: async (args: {
				where: {
					workspaceId?: string;
					skuKey?: { in: string[] };
					deletedAt?: null;
				};
			}) => {
				return (
					variants.find(
						(v) =>
							(args.where.workspaceId === undefined ||
								v.workspaceId === args.where.workspaceId) &&
							(args.where.deletedAt !== null || v.deletedAt === null) &&
							(args.where.skuKey === undefined ||
								args.where.skuKey.in.includes(v.skuKey)),
					) ?? null
				);
			},
			create: async (args: {
				data: Omit<VariantRow, "id" | "createdAt" | "updatedAt" | "deletedAt">;
			}) => {
				checkActiveSkuUnique(args.data.workspaceId, args.data.skuKey);
				const now = new Date();
				const row: VariantRow = {
					...args.data,
					id: nextUuid(),
					createdAt: now,
					updatedAt: now,
					deletedAt: null,
				};
				variants.push(row);
				return { ...row };
			},
			createMany: async (args: {
				data: Array<
					Omit<VariantRow, "id" | "createdAt" | "updatedAt" | "deletedAt">
				>;
			}) => {
				for (let i = 0; i < args.data.length; i++) {
					const item = args.data[i];
					if (!item) continue;
					if (options?.failOnVariantCreateMany && i === 1) {
						throw new Error("Simulated failure on second variant");
					}
					checkActiveSkuUnique(item.workspaceId, item.skuKey);
					const now = new Date();
					variants.push({
						...item,
						id: nextUuid(),
						createdAt: now,
						updatedAt: now,
						deletedAt: null,
					});
				}
				return { count: args.data.length };
			},
			update: async (args: {
				where: { id: string };
				data: Partial<VariantRow>;
			}) => {
				const idx = variants.findIndex((v) => v.id === args.where.id);
				if (idx === -1) throw new Error("Not found");
				const existing = variants[idx] as VariantRow;
				const nextSkuKey = args.data.skuKey ?? existing.skuKey;
				if ((args.data.deletedAt ?? existing.deletedAt) === null) {
					checkActiveSkuUnique(existing.workspaceId, nextSkuKey, existing.id);
				}
				const updated: VariantRow = {
					...existing,
					...args.data,
					updatedAt: new Date(),
				};
				variants[idx] = updated;
				return { ...updated };
			},
			updateMany: async (args: {
				where: {
					id?: { in: string[] };
					productId?: string | { in: string[] };
					workspaceId?: string;
					deletedAt?: null;
				};
				data: Partial<VariantRow>;
			}) => {
				let count = 0;
				for (let i = 0; i < variants.length; i++) {
					const v = variants[i] as VariantRow;
					if (args.where.id && !args.where.id.in.includes(v.id)) continue;
					if (typeof args.where.productId === "string") {
						if (v.productId !== args.where.productId) continue;
					} else if (
						args.where.productId &&
						!args.where.productId.in.includes(v.productId)
					) {
						continue;
					}
					if (
						args.where.workspaceId !== undefined &&
						v.workspaceId !== args.where.workspaceId
					)
						continue;
					if (args.where.deletedAt === null && v.deletedAt !== null) continue;
					variants[i] = { ...v, ...args.data, updatedAt: new Date() };
					count++;
				}
				return { count };
			},
		},
		stock: {
			findMany: async (args: {
				where: {
					workspaceId: string;
					variant?: {
						deletedAt?: null;
						product?: { deletedAt?: null };
					};
					warehouse?: {
						deletedAt?: null;
						status?: "ACTIVE" | "INACTIVE";
					};
				};
			}) => {
				return stocks
					.filter((s) => {
						if (s.workspaceId !== args.where.workspaceId) return false;
						const variant = variants.find((v) => v.id === s.variantId);
						if (!variant) return false;
						if (
							args.where.variant?.deletedAt === null &&
							variant.deletedAt !== null
						) {
							return false;
						}
						if (args.where.variant?.product?.deletedAt === null) {
							const product = products.find((p) => p.id === variant.productId);
							if (!product || product.deletedAt !== null) return false;
						}
						const warehouse = warehouses.find((w) => w.id === s.warehouseId);
						if (!warehouse) return false;
						if (
							args.where.warehouse?.deletedAt === null &&
							warehouse.deletedAt !== null
						) {
							return false;
						}
						if (
							args.where.warehouse?.status !== undefined &&
							warehouse.status !== args.where.warehouse.status
						) {
							return false;
						}
						return true;
					})
					.map((s) => {
						const variant = variants.find((v) => v.id === s.variantId);
						return {
							quantity: s.quantity,
							variant: { productId: variant?.productId ?? "" },
						};
					});
			},
		},
	};

	return Object.assign(dbObj, { _warehouses: warehouses, _stocks: stocks });
}

function baseVariant(
	overrides?: Partial<CreateProductInput["variants"][number]>,
) {
	return {
		variantTypeId: VTYPE1,
		name: "Default",
		sku: "SKU-001",
		sellingPrice: 2500,
		shippingCharged: 500,
		mapPrice: 2400,
		cogs: 800,
		prepAndLabel: 100,
		channelInbound: 50,
		shippingCost: 300,
		inboundWarehouse: 50,
		otherCosts: 100,
		...overrides,
	};
}

function baseInput(
	overrides?: Partial<CreateProductInput>,
): CreateProductInput {
	return createProductSchema.parse({
		name: "Wireless Mouse",
		brandId: BRAND1,
		productCategoryId: CAT1,
		upc: "012345678901",
		asin: "B08N5WRWNW",
		salesChannel: "AMAZON",
		fulfillment: "FBA",
		links: ["https://example.com/product"],
		description: "Ergonomic wireless mouse",
		variants: [baseVariant()],
		...overrides,
	});
}

describe("products HTTP routes auth", () => {
	it("returns 401 for unauthenticated requests on all product endpoints", async () => {
		const base = `/api/workspaces/${WS1}/products`;
		expect((await request(app).get(base)).status).toBe(401);
		expect((await request(app).get(`${base}/skus`)).status).toBe(401);
		expect((await request(app).get(`${base}/${WS1}`)).status).toBe(401);
		expect((await request(app).post(base).send(baseInput())).status).toBe(401);
		expect(
			(await request(app).patch(`${base}/${WS1}`).send({ name: "X" })).status,
		).toBe(401);
		expect((await request(app).delete(`${base}/${WS1}`)).status).toBe(401);
		expect(
			(
				await request(app)
					.post(`${base}/bulk/delete`)
					.send({ productIds: [WS1] })
			).status,
		).toBe(401);
		expect((await request(app).post(`${base}/${WS1}/copy`)).status).toBe(401);
	});
});

describe("products schemas & validations", () => {
	it("rejects no variants, 51 variants, duplicate SKUs in request, bad UPCs, bad links, and cost above cap", () => {
		expect(
			createProductSchema.safeParse({ ...baseInput(), variants: [] }).success,
		).toBe(false);

		const fiftyOne = Array.from({ length: 51 }, (_, i) =>
			baseVariant({ sku: `SKU-${i}`, name: `V-${i}` }),
		);
		expect(
			createProductSchema.safeParse({ ...baseInput(), variants: fiftyOne })
				.success,
		).toBe(false);

		const dupSkuResult = createProductSchema.safeParse({
			...baseInput(),
			variants: [
				baseVariant({ sku: "ABC-1", name: "V1" }),
				baseVariant({ sku: "abc-1", name: "V2" }),
			],
		});
		expect(dupSkuResult.success).toBe(false);
		if (!dupSkuResult.success) {
			expect(dupSkuResult.error.issues[0]?.path).toEqual([
				"variants",
				1,
				"sku",
			]);
		}

		// UPC validations: missing, non-digit, 11 digits, 15 digits rejected; 12/13/14 accepted with leading 0 preserved
		const rawBase = baseInput();
		const { upc: _omit, ...withoutUpc } = rawBase;
		expect(createProductSchema.safeParse(withoutUpc).success).toBe(false);
		expect(
			createProductSchema.safeParse({ ...rawBase, upc: "01234567890A" })
				.success,
		).toBe(false);
		expect(
			createProductSchema.safeParse({ ...rawBase, upc: "12345678901" }).success,
		).toBe(false);
		expect(
			createProductSchema.safeParse({ ...rawBase, upc: "123456789012345" })
				.success,
		).toBe(false);

		for (const validUpc of [
			"012345678901",
			"0123456789012",
			"01234567890123",
		]) {
			const parsed = createProductSchema.parse({ ...rawBase, upc: validUpc });
			expect(parsed.upc).toBe(validUpc);
			expect(parsed.upc.startsWith("0")).toBe(true);
		}

		// Bad links
		expect(
			createProductSchema.safeParse({
				...rawBase,
				links: ["ftp://example.com"],
			}).success,
		).toBe(false);
		expect(
			createProductSchema.safeParse({ ...rawBase, links: ["not-a-url"] })
				.success,
		).toBe(false);

		// Scheme-less links are normalized to https
		const bareLink = createProductSchema.parse({
			...rawBase,
			links: ["example.com/product"],
		});
		expect(bareLink.links).toEqual(["https://example.com/product"]);
		expect(
			createProductSchema.parse({
				...rawBase,
				links: ["https://example.com/product"],
			}).links,
		).toEqual(["https://example.com/product"]);

		// Cost above MAX_MONEY_CENTS
		expect(
			createProductSchema.safeParse({
				...rawBase,
				variants: [baseVariant({ sellingPrice: MAX_MONEY_CENTS + 1 })],
			}).success,
		).toBe(false);
	});

	it("accepts every channel/fulfillment pair including FBM on all channels", () => {
		const channels = ["AMAZON", "SHOPIFY", "WALMART"] as const;
		const fulfillments = ["DROPSHIP", "FBA", "FBM", "WFS"] as const;
		for (const salesChannel of channels) {
			for (const fulfillment of fulfillments) {
				const res = createProductSchema.safeParse({
					...baseInput(),
					salesChannel,
					fulfillment,
				});
				expect(res.success).toBe(true);
			}
		}
	});
});

describe("products service", () => {
	it("creates product with calculated fields per channel and preserves leading-zero UPC", async () => {
		const db = makeInMemoryDb();
		const prisma = db as unknown as PrismaClient;

		// AMAZON (15%): salesPrice = 2500+500 = 3000; sellerFee = 450; otherCosts sum = 1400; totalCosts = 1850; marginAmount = 1150; marginPercent = 62.16
		const amazon = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({ salesChannel: "AMAZON", fulfillment: "FBA" }),
		});
		expect(amazon.upc).toBe("012345678901");
		expect(amazon.variants[0]).toMatchObject({
			salesPrice: 3000,
			sellerFee: 450,
			totalCosts: 1850,
			marginAmount: 1150,
			marginPercent: 62.16,
		});

		// SHOPIFY (4%): salesPrice = 3000; sellerFee = 120; totalCosts = 1520; marginAmount = 1480; marginPercent = 97.37
		const shopify = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				salesChannel: "SHOPIFY",
				fulfillment: "DROPSHIP",
				variants: [baseVariant({ sku: "SKU-SHOP" })],
			}),
		});
		expect(shopify.variants[0]).toMatchObject({
			salesPrice: 3000,
			sellerFee: 120,
			totalCosts: 1520,
			marginAmount: 1480,
			marginPercent: 97.37,
		});

		// WALMART (15%)
		const walmart = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				salesChannel: "WALMART",
				fulfillment: "WFS",
				variants: [baseVariant({ sku: "SKU-WAL" })],
			}),
		});
		expect(walmart.variants[0]).toMatchObject({
			salesPrice: 3000,
			sellerFee: 450,
			totalCosts: 1850,
			marginAmount: 1150,
			marginPercent: 62.16,
		});
	});

	it("rejects cross-workspace brand/category/variantType with 400 and inaccessible workspace with 404", async () => {
		const db = makeInMemoryDb();
		const prisma = db as unknown as PrismaClient;

		await expect(
			createProduct(prisma, {
				userId: "u-1",
				workspaceId: WS1,
				input: baseInput({ brandId: BRAND_OTHER }),
			}),
		).rejects.toMatchObject({ status: 400, details: { field: "brandId" } });

		await expect(
			createProduct(prisma, {
				userId: "u-1",
				workspaceId: WS1,
				input: baseInput({ productCategoryId: CAT_OTHER }),
			}),
		).rejects.toMatchObject({
			status: 400,
			details: { field: "productCategoryId" },
		});

		await expect(
			createProduct(prisma, {
				userId: "u-1",
				workspaceId: WS1,
				input: baseInput({
					variants: [baseVariant({ variantTypeId: VTYPE_OTHER })],
				}),
			}),
		).rejects.toMatchObject({
			status: 400,
			details: { field: "variantTypeId" },
		});

		await expect(
			getProduct(prisma, { userId: "u-1", workspaceId: WS_OTHER, id: WS1 }),
		).rejects.toMatchObject({ status: 404 });
	});

	it("enforces case-insensitive active SKU uniqueness (409) and allows reuse after delete", async () => {
		const db = makeInMemoryDb();
		const prisma = db as unknown as PrismaClient;

		const created = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({ variants: [baseVariant({ sku: "Alpha-1" })] }),
		});

		await expect(
			createProduct(prisma, {
				userId: "u-1",
				workspaceId: WS1,
				input: baseInput({ variants: [baseVariant({ sku: "alpha-1" })] }),
			}),
		).rejects.toMatchObject({
			status: 409,
			details: { field: "sku", sku: "Alpha-1" },
		});

		await deleteProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: created.id,
		});

		const recreated = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({ variants: [baseVariant({ sku: "alpha-1" })] }),
		});
		expect(recreated.variants[0]?.sku).toBe("alpha-1");
	});

	it("handles concurrent duplicate SKU create (one succeeds, one throws 409)", async () => {
		const db = makeInMemoryDb();
		const prisma = db as unknown as PrismaClient;

		const results = await Promise.allSettled([
			createProduct(prisma, {
				userId: "u-1",
				workspaceId: WS1,
				input: baseInput({ variants: [baseVariant({ sku: "RACE-1" })] }),
			}),
			createProduct(prisma, {
				userId: "u-1",
				workspaceId: WS1,
				input: baseInput({ variants: [baseVariant({ sku: "race-1" })] }),
			}),
		]);

		const fulfilled = results.filter((r) => r.status === "fulfilled");
		const rejected = results.filter((r) => r.status === "rejected");
		expect(fulfilled).toHaveLength(1);
		expect(rejected).toHaveLength(1);
		expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
			status: 409,
			details: { field: "sku" },
		});
	});

	it("rolls back the entire transaction if variant creation fails on the second variant", async () => {
		const db = makeInMemoryDb({ failOnVariantCreateMany: true });
		const prisma = db as unknown as PrismaClient;

		await expect(
			createProduct(prisma, {
				userId: "u-1",
				workspaceId: WS1,
				input: baseInput({
					variants: [
						baseVariant({ sku: "V-1", name: "First" }),
						baseVariant({ sku: "V-2", name: "Second" }),
					],
				}),
			}),
		).rejects.toThrow("Simulated failure on second variant");

		expect(db._products).toHaveLength(0);
		expect(db._variants).toHaveLength(0);
	});

	it("lists products with pagination, sort, filters, status filters, and SKU combo-box", async () => {
		const db = makeInMemoryDb();
		const prisma = db as unknown as PrismaClient;

		const zebra = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				name: "Zebra",
				brandId: BRAND1,
				salesChannel: "AMAZON",
				fulfillment: "FBA",
				variants: [
					baseVariant({ sku: "Z-1", sellingPrice: 1500 }),
					baseVariant({ sku: "Z-2", sellingPrice: 1200 }),
				],
			}),
		});
		await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				name: "Alpha",
				brandId: BRAND2,
				salesChannel: "SHOPIFY",
				fulfillment: "DROPSHIP",
				variants: [baseVariant({ sku: "A-1", sellingPrice: 900 })],
			}),
		});

		const sortedAsc = await listProducts(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			query: { page: 1, pageSize: 1, sortBy: "name", sortDir: "asc" },
		});
		expect(sortedAsc.total).toBe(2);
		expect(sortedAsc.items).toHaveLength(1);
		expect(sortedAsc.items[0]?.name).toBe("Alpha");

		const byBrand = await listProducts(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			query: {
				page: 1,
				pageSize: 20,
				brandId: BRAND1,
				sortBy: "createdAt",
				sortDir: "desc",
			},
		});
		expect(byBrand.items).toHaveLength(1);
		expect(byBrand.items[0]?.minSellingPrice).toBe(1200);
		expect(byBrand.items[0]?.variantCount).toBe(2);

		const bySku = await listProducts(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			query: {
				page: 1,
				pageSize: 20,
				sku: "z-2",
				sortBy: "createdAt",
				sortDir: "desc",
			},
		});
		expect(bySku.items).toHaveLength(1);
		expect(bySku.items[0]?.name).toBe("Zebra");

		const byFulfillment = await listProducts(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			query: {
				page: 1,
				pageSize: 20,
				fulfillment: "DROPSHIP",
				sortBy: "createdAt",
				sortDir: "desc",
			},
		});
		expect(byFulfillment.items).toHaveLength(1);
		expect(byFulfillment.items[0]?.name).toBe("Alpha");

		// Without any stock rows, all products have totalStock = 0 (OUT_OF_STOCK)
		const outOfStock = await listProducts(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			query: {
				page: 1,
				pageSize: 20,
				status: "OUT_OF_STOCK",
				sortBy: "createdAt",
				sortDir: "desc",
			},
		});
		expect(outOfStock.total).toBe(2);

		const inStock = await listProducts(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			query: {
				page: 1,
				pageSize: 20,
				status: "IN_STOCK",
				sortBy: "createdAt",
				sortDir: "desc",
			},
		});
		expect(inStock.total).toBe(0);

		const lowStock = await listProducts(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			query: {
				page: 1,
				pageSize: 20,
				status: "LOW_STOCK",
				sortBy: "createdAt",
				sortDir: "desc",
			},
		});
		expect(lowStock.total).toBe(0);

		const skus = await listProductSkus(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			query: { search: "z-", limit: 20 },
		});
		expect(skus).toEqual([{ sku: "Z-1" }, { sku: "Z-2" }]);

		// Server-side search across product name, brand name, ASIN, and variant SKU
		const searchByName = await listProducts(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			query: {
				page: 1,
				pageSize: 20,
				search: "alp",
				sortBy: "createdAt",
				sortDir: "desc",
			},
		});
		expect(searchByName.items.map((i) => i.name)).toEqual(["Alpha"]);

		const searchBySku = await listProducts(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			query: {
				page: 1,
				pageSize: 20,
				search: "z-2",
				sortBy: "createdAt",
				sortDir: "desc",
			},
		});
		expect(searchBySku.items.map((i) => i.name)).toEqual(["Zebra"]);

		const searchByBrand = await listProducts(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			query: {
				page: 1,
				pageSize: 20,
				search: "beta",
				sortBy: "createdAt",
				sortDir: "desc",
			},
		});
		expect(searchByBrand.items.map((i) => i.name)).toEqual(["Alpha"]);

		await deleteProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: zebra.id,
		});
		const skusAfterDelete = await listProductSkus(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			query: { search: "z-", limit: 20 },
		});
		expect(skusAfterDelete).toEqual([]);
	});

	it("updates basic fields, variants (add/update/remove/reorder), channel recalculation, and rejects foreign/deleted variant IDs", async () => {
		const db = makeInMemoryDb();
		const prisma = db as unknown as PrismaClient;

		const p1 = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				salesChannel: "AMAZON",
				fulfillment: "DROPSHIP",
				variants: [
					baseVariant({ sku: "P1-A", name: "First" }),
					baseVariant({ sku: "P1-B", name: "Second" }),
				],
			}),
		});
		const p2 = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				variants: [baseVariant({ sku: "P2-A", name: "Other" })],
			}),
		});

		const v1Id = p1.variants[0]?.id as string;
		const v2Id = p1.variants[1]?.id as string;
		const p2VariantId = p2.variants[0]?.id as string;

		// Basic fields only + channel change recalculates sellerFee (15% -> 4%)
		const channelUpdated = await updateProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: p1.id,
			input: updateProductSchema.parse({
				name: "Renamed Mouse",
				salesChannel: "SHOPIFY",
			}),
		});
		expect(channelUpdated.name).toBe("Renamed Mouse");
		expect(channelUpdated.variants).toHaveLength(2);
		expect(channelUpdated.variants[0]?.sellerFee).toBe(120);

		// Rename SKU to its own value (no conflict) + reorder + remove v1 + add v3
		const variantsUpdated = await updateProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: p1.id,
			input: updateProductSchema.parse({
				variants: [
					baseVariant({ variantTypeId: VTYPE2, sku: "P1-C", name: "Added" }),
					baseVariant({ id: v2Id, sku: "P1-B", name: "Kept & Reordered" }),
				],
			}),
		});
		expect(variantsUpdated.variants.map((v) => v.sku)).toEqual([
			"P1-C",
			"P1-B",
		]);
		expect(variantsUpdated.variants.map((v) => v.position)).toEqual([0, 1]);

		// Duplicate SKU on edit -> 409
		await expect(
			updateProduct(prisma, {
				userId: "u-1",
				workspaceId: WS1,
				id: p1.id,
				input: updateProductSchema.parse({
					variants: [baseVariant({ id: v2Id, sku: "P2-A", name: "Conflict" })],
				}),
			}),
		).rejects.toMatchObject({
			status: 409,
			details: { field: "sku", sku: "P2-A" },
		});

		// Variant id from another product in same workspace -> 400
		await expect(
			updateProduct(prisma, {
				userId: "u-1",
				workspaceId: WS1,
				id: p1.id,
				input: updateProductSchema.parse({
					variants: [
						baseVariant({ id: p2VariantId, sku: "P2-A", name: "Steal" }),
					],
				}),
			}),
		).rejects.toMatchObject({ status: 400, details: { field: "variants" } });

		// Soft-deleted variant id -> 400
		await expect(
			updateProduct(prisma, {
				userId: "u-1",
				workspaceId: WS1,
				id: p1.id,
				input: updateProductSchema.parse({
					variants: [baseVariant({ id: v1Id, sku: "P1-A", name: "Deleted" })],
				}),
			}),
		).rejects.toMatchObject({ status: 400, details: { field: "variants" } });
	});

	it("copies product preserving UPC, truncating 200-char name, and incrementing SKU suffixes", async () => {
		const db = makeInMemoryDb();
		const prisma = db as unknown as PrismaClient;

		const longName = "X".repeat(200);
		const source = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				name: longName,
				upc: "098765432109",
				variants: [baseVariant({ sku: "ITEM-1" })],
			}),
		});

		const copy1 = await copyProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: source.id,
		});
		expect(copy1.name).toHaveLength(200);
		expect(copy1.name.endsWith(" (Copy)")).toBe(true);
		expect(copy1.upc).toBe("098765432109");
		expect(copy1.variants[0]?.sku).toBe("ITEM-1-COPY");

		const copy2 = await copyProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: source.id,
		});
		expect(copy2.variants[0]?.sku).toBe("ITEM-1-COPY-2");
	});

	it("attaches imageAssetId to product and variant, rejects cross-workspace asset (400), clears with null, and copy shares asset", async () => {
		const db = makeInMemoryDb();
		const prisma = db as unknown as PrismaClient;

		const assetProduct = "01950000-0000-7000-8000-000000000901";
		const assetVariant = "01950000-0000-7000-8000-000000000902";
		const assetOtherWs = "01950000-0000-7000-8000-000000000903";
		db._mediaAssets.push(
			{
				id: assetProduct,
				workspaceId: WS1,
				provider: "imagekit",
				storageKey: `/workspaces/${WS1}/products/p.png`,
				width: 800,
				height: 600,
				deletedAt: null,
			},
			{
				id: assetVariant,
				workspaceId: WS1,
				provider: "imagekit",
				storageKey: `/workspaces/${WS1}/products/v.png`,
				width: 400,
				height: 400,
				deletedAt: null,
			},
			{
				id: assetOtherWs,
				workspaceId: WS_OTHER,
				provider: "imagekit",
				storageKey: `/workspaces/${WS_OTHER}/products/o.png`,
				width: 400,
				height: 400,
				deletedAt: null,
			},
		);

		await expect(
			createProduct(prisma, {
				userId: "u-1",
				workspaceId: WS1,
				input: baseInput({ imageAssetId: assetOtherWs }),
			}),
		).rejects.toMatchObject({
			status: 400,
			details: { field: "imageAssetId" },
		});

		const created = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				imageAssetId: assetProduct,
				variants: [baseVariant({ sku: "IMG-1", imageAssetId: assetVariant })],
			}),
		});
		expect(created.image?.id).toBe(assetProduct);
		expect(created.image?.url).toContain("1200");
		expect(created.variants[0]?.image?.id).toBe(assetVariant);

		const list = await listProducts(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			query: { page: 1, pageSize: 20, sortBy: "createdAt", sortDir: "desc" },
		});
		expect(list.items[0]?.image).toContain("160");

		const copied = await copyProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: created.id,
		});
		expect(copied.image?.id).toBe(assetProduct);
		expect(copied.variants[0]?.image?.id).toBe(assetVariant);

		const cleared = await updateProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: created.id,
			input: updateProductSchema.parse({ imageAssetId: null }),
		});
		expect(cleared.image).toBeNull();
	});

	it("validates, creates, updates, reorders, clears, copies, and rolls back FAQs", async () => {
		const twentyFaqs = Array.from({ length: 20 }, (_, i) => ({
			question: `Q${i + 1}?`,
			answer: `A${i + 1}`,
		}));
		const twentyOneFaqs = [...twentyFaqs, { question: "Q21?", answer: "A21" }];

		expect(
			createProductSchema.safeParse({ ...baseInput(), faqs: twentyOneFaqs })
				.success,
		).toBe(false);

		const emptyQ = createProductSchema.safeParse({
			...baseInput(),
			faqs: [{ question: "   ", answer: "Valid answer" }],
		});
		expect(emptyQ.success).toBe(false);
		if (!emptyQ.success) {
			expect(emptyQ.error.issues[0]?.path).toEqual(["faqs", 0, "question"]);
		}

		const emptyA = createProductSchema.safeParse({
			...baseInput(),
			faqs: [{ question: "Valid?", answer: "" }],
		});
		expect(emptyA.success).toBe(false);
		if (!emptyA.success) {
			expect(emptyA.error.issues[0]?.path).toEqual(["faqs", 0, "answer"]);
		}

		expect(
			createProductSchema.safeParse({
				...baseInput(),
				faqs: [{ question: "Q".repeat(301), answer: "A" }],
			}).success,
		).toBe(false);
		expect(
			createProductSchema.safeParse({
				...baseInput(),
				faqs: [{ question: "Q", answer: "A".repeat(2001) }],
			}).success,
		).toBe(false);

		const db = makeInMemoryDb();
		const prisma = db as unknown as PrismaClient;

		// 0 FAQs
		const zero = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({ variants: [baseVariant({ sku: "FAQ-0" })] }),
		});
		expect(zero.faqs).toEqual([]);

		// 20 FAQs
		const max = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				variants: [baseVariant({ sku: "FAQ-20" })],
				faqs: twentyFaqs,
			}),
		});
		expect(max.faqs).toHaveLength(20);
		expect(max.faqs[0]?.question).toBe("Q1?");
		expect(max.faqs[19]?.question).toBe("Q20?");

		// 1 FAQ -> update without faqs leaves untouched -> reorder -> copy -> clear with []
		const one = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				variants: [baseVariant({ sku: "FAQ-1" })],
				faqs: [{ question: "First?", answer: "First answer" }],
			}),
		});
		expect(one.faqs).toHaveLength(1);

		const untouched = await updateProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: one.id,
			input: updateProductSchema.parse({ name: "Updated Name Only" }),
		});
		expect(untouched.faqs.map((f) => f.question)).toEqual(["First?"]);

		const reordered = await updateProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: one.id,
			input: updateProductSchema.parse({
				faqs: [
					{ question: "Second?", answer: "Second answer" },
					{ question: "First?", answer: "First answer" },
				],
			}),
		});
		expect(reordered.faqs.map((f) => f.question)).toEqual([
			"Second?",
			"First?",
		]);

		const copied = await copyProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: one.id,
		});
		expect(copied.faqs.map((f) => f.question)).toEqual(["Second?", "First?"]);

		await expect(
			getProduct(prisma, { userId: "u-1", workspaceId: WS_OTHER, id: one.id }),
		).rejects.toMatchObject({ status: 404 });

		const cleared = await updateProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: one.id,
			input: updateProductSchema.parse({ faqs: [] }),
		});
		expect(cleared.faqs).toEqual([]);

		// Transaction rollback on FAQ update preserves old FAQs
		const rollbackDb = makeInMemoryDb({ failOnFaqCreateMany: false });
		const rollbackPrisma = rollbackDb as unknown as PrismaClient;
		const seeded = await createProduct(rollbackPrisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				variants: [baseVariant({ sku: "FAQ-RB" })],
				faqs: [{ question: "Original?", answer: "Keep me" }],
			}),
		});
		// Simulate failure on next FAQ createMany during update
		rollbackDb.productFaq.createMany = async () => {
			throw new Error("Simulated FAQ update failure");
		};
		await expect(
			updateProduct(rollbackPrisma, {
				userId: "u-1",
				workspaceId: WS1,
				id: seeded.id,
				input: updateProductSchema.parse({
					faqs: [{ question: "Replacement?", answer: "Should roll back" }],
				}),
			}),
		).rejects.toThrow("Simulated FAQ update failure");
		const afterRollback = await getProduct(rollbackPrisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: seeded.id,
		});
		expect(afterRollback.faqs.map((f) => f.question)).toEqual(["Original?"]);
	});

	it("sanitizes product content on write, replaces on update vs preserves when omitted, copies, and rolls back", async () => {
		const db = makeInMemoryDb();
		const prisma = db as unknown as PrismaClient;

		const created = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: createProductSchema.parse({
				...baseInput(),
				variants: [baseVariant({ sku: "CNT-1" })],
				content: {
					title: "<strong>Bold</strong><script>alert(1)</script> Title",
					subtitle: "<em>Sub</em>",
					about:
						'<p>About <a href="https://example.com" onclick="alert(1)">here</a></p>',
					description: "<p>Rich description</p><p><br></p>",
					aplusContent:
						"<h2>Module</h2><p>Text only</p><img src=x onerror=alert(1)>",
					keywords: ["Mouse", "mouse", "Wireless"],
				},
			}),
		});

		expect(created.content).toEqual({
			title: "<strong>Bold</strong> Title",
			subtitle: "<em>Sub</em>",
			about:
				'<p>About <a href="https://example.com" rel="noopener noreferrer" target="_blank">here</a></p>',
			description: "<p>Rich description</p>",
			aplusContent: "<h2>Module</h2><p>Text only</p>",
			keywords: ["Mouse", "Wireless"],
		});

		// Update without content leaves existing content untouched
		const untouched = await updateProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: created.id,
			input: updateProductSchema.parse({ name: "Renamed" }),
		});
		expect(untouched.content).toEqual(created.content);

		// Update with content replaces the whole content (omitted fields cleared)
		const replaced = await updateProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: created.id,
			input: updateProductSchema.parse({
				content: {
					title: "Updated title",
					keywords: ["NewKey"],
				},
			}),
		});
		expect(replaced.content).toEqual({
			title: "Updated title",
			subtitle: null,
			about: null,
			description: null,
			aplusContent: null,
			keywords: ["NewKey"],
		});

		// Copy duplicates content and keywords
		const copied = await copyProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: created.id,
		});
		expect(copied.content).toEqual(replaced.content);

		// Other workspace 404
		await expect(
			getProduct(prisma, {
				userId: "u-1",
				workspaceId: WS_OTHER,
				id: created.id,
			}),
		).rejects.toMatchObject({ status: 404 });

		// Rollback on failed content upsert preserves old content
		db.productContent.upsert = async () => {
			throw new Error("Simulated content upsert failure");
		};
		await expect(
			updateProduct(prisma, {
				userId: "u-1",
				workspaceId: WS1,
				id: created.id,
				input: updateProductSchema.parse({
					content: { title: "Should roll back", keywords: [] },
				}),
			}),
		).rejects.toThrow("Simulated content upsert failure");

		const afterRollback = await getProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: created.id,
		});
		expect(afterRollback.content).toEqual(replaced.content);
	});

	it("returns 413 cleanly when product write body exceeds 256kb while keeping 100kb limit on other routes", async () => {
		const testApp = express();
		testApp.use((_req, res, next) => {
			res.locals.authUser = { id: "u-1" };
			next();
		});
		testApp.use(
			"/api/workspaces/:workspaceId/products",
			createProductsRoutes(storageRegistry),
		);
		testApp.use(errorHandler);

		const bigPayload = JSON.stringify({ pad: "x".repeat(270 * 1024) });
		const resProduct = await request(testApp)
			.post(`/api/workspaces/${WS1}/products`)
			.set("Content-Type", "application/json")
			.send(bigPayload);
		expect(resProduct.status).toBe(413);
		expect(resProduct.body).toMatchObject({
			success: false,
			error: { code: "PAYLOAD_TOO_LARGE" },
		});

		const resPatch = await request(testApp)
			.patch(`/api/workspaces/${WS1}/products/${WS1}`)
			.set("Content-Type", "application/json")
			.send(bigPayload);
		expect(resPatch.status).toBe(413);
		expect(resPatch.body).toMatchObject({
			success: false,
			error: { code: "PAYLOAD_TOO_LARGE" },
		});

		const mediumPayload = JSON.stringify({ pad: "x".repeat(120 * 1024) });
		const resOther = await request(app)
			.post(`/api/workspaces/${WS1}/brands`)
			.set("Content-Type", "application/json")
			.send(mediumPayload);
		expect(resOther.status).toBe(413);
		expect(resOther.body).toMatchObject({
			success: false,
			error: { code: "PAYLOAD_TOO_LARGE" },
		});
	});

	it("validates bulkDeleteProductsSchema and deduplicates productIds", () => {
		expect(bulkDeleteProductsSchema.safeParse({ productIds: [] }).success).toBe(
			false,
		);
		const tooMany = Array.from({ length: MAX_PRODUCT_BULK_IDS + 1 }, () =>
			crypto.randomUUID(),
		);
		expect(
			bulkDeleteProductsSchema.safeParse({ productIds: tooMany }).success,
		).toBe(false);

		const id1 = crypto.randomUUID();
		const id2 = crypto.randomUUID();
		const parsed = bulkDeleteProductsSchema.parse({
			productIds: [id1, id2, id1],
		});
		expect(parsed.productIds).toEqual([id1, id2]);
	});

	it("bulkDeleteProducts soft-deletes selected products and their variants in one transaction", async () => {
		const db = makeInMemoryDb();
		const prisma = db as unknown as PrismaClient;

		const p1 = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				name: "Bulk One",
				variants: [baseVariant({ sku: "BULK-1" })],
			}),
		});
		const p2 = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				name: "Bulk Two",
				variants: [
					baseVariant({ sku: "BULK-2A", name: "A" }),
					baseVariant({ sku: "BULK-2B", name: "B" }),
				],
			}),
		});
		const pKeep = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				name: "Keep Me",
				variants: [baseVariant({ sku: "KEEP-1" })],
			}),
		});

		const result = await bulkDeleteProducts(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: bulkDeleteProductsSchema.parse({
				productIds: [p1.id, p2.id],
			}),
		});
		expect(result).toEqual({ deletedCount: 2 });

		const listed = await listProducts(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			query: { page: 1, pageSize: 20, sortBy: "createdAt", sortDir: "desc" },
		});
		expect(listed.items.map((item) => item.id)).toEqual([pKeep.id]);

		const skus = await listProductSkus(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			query: { search: "BULK-", limit: 20 },
		});
		expect(skus).toEqual([]);

		// Deleting already-deleted products returns 404
		await expect(
			bulkDeleteProducts(prisma, {
				userId: "u-1",
				workspaceId: WS1,
				input: bulkDeleteProductsSchema.parse({
					productIds: [p1.id, p2.id],
				}),
			}),
		).rejects.toMatchObject({ status: 404 });

		// SKU can be reused after bulk delete
		const recreated = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				name: "Recreated",
				variants: [baseVariant({ sku: "BULK-1" })],
			}),
		});
		expect(recreated.variants[0]?.sku).toBe("BULK-1");
	});

	it("supports null UPC in DTO, copy, update without upc, rejects invalid upc on update, and searches by UPC safely", async () => {
		const db = makeInMemoryDb();
		const prisma = db as unknown as PrismaClient;

		const created = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				name: "Imported Product",
				upc: "111222333444",
				variants: [baseVariant({ sku: "IMP-1" })],
			}),
		});
		const withUpc = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				name: "Catalog Product",
				upc: "999888777666",
				variants: [baseVariant({ sku: "CAT-1" })],
			}),
		});

		// Simulate an imported product whose UPC is null in the database
		const importedRow = db._products.find((p) => p.id === created.id);
		expect(importedRow).toBeDefined();
		if (importedRow) importedRow.upc = null;

		const detail = await getProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: created.id,
		});
		expect(detail.upc).toBeNull();

		const copied = await copyProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: created.id,
		});
		expect(copied.upc).toBeNull();

		// Updating without sending upc is allowed and preserves null
		const updated = await updateProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			id: created.id,
			input: updateProductSchema.parse({ name: "Imported Product Renamed" }),
		});
		expect(updated.name).toBe("Imported Product Renamed");
		expect(updated.upc).toBeNull();

		// Sending an invalid or null UPC on update is rejected by updateProductSchema
		expect(updateProductSchema.safeParse({ upc: "" }).success).toBe(false);
		expect(updateProductSchema.safeParse({ upc: "12345" }).success).toBe(false);
		expect(updateProductSchema.safeParse({ upc: null }).success).toBe(false);

		// Searching by UPC still works when some products have null UPC
		const searchRes = await listProducts(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			query: {
				page: 1,
				pageSize: 10,
				search: "999888",
				sortBy: "createdAt",
				sortDir: "desc",
			},
		});
		expect(searchRes.items.map((i) => i.id)).toEqual([withUpc.id]);
	});

	it("filters products by real stock across active warehouses (0 = OUT_OF_STOCK, 1..10 = LOW_STOCK, >10 = IN_STOCK)", async () => {
		const db = makeInMemoryDb();
		const prisma = db as unknown as PrismaClient;

		const whActive = "01950000-0000-7000-8000-00000000a001";
		const whInactive = "01950000-0000-7000-8000-00000000a002";
		const whDeleted = "01950000-0000-7000-8000-00000000a003";
		db._warehouses.push(
			{ id: whActive, workspaceId: WS1, status: "ACTIVE", deletedAt: null },
			{ id: whInactive, workspaceId: WS1, status: "INACTIVE", deletedAt: null },
			{
				id: whDeleted,
				workspaceId: WS1,
				status: "ACTIVE",
				deletedAt: new Date(),
			},
		);

		const pOut = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				name: "Zero Stock",
				variants: [baseVariant({ sku: "ZERO-1" })],
			}),
		});
		const pLow = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				name: "Low Stock",
				variants: [
					baseVariant({ name: "V1", sku: "LOW-1" }),
					baseVariant({ name: "V2", sku: "LOW-2" }),
				],
			}),
		});
		const pIn = await createProduct(prisma, {
			userId: "u-1",
			workspaceId: WS1,
			input: baseInput({
				name: "In Stock",
				variants: [
					baseVariant({ name: "V1", sku: "IN-1" }),
					baseVariant({ name: "V2", sku: "IN-2" }),
				],
			}),
		});

		// pOut has 50 units in INACTIVE and 50 in deleted warehouse -> still 0 active stock
		db._stocks.push(
			{
				workspaceId: WS1,
				variantId: pOut.variants[0]?.id ?? "",
				warehouseId: whInactive,
				quantity: 50,
			},
			{
				workspaceId: WS1,
				variantId: pOut.variants[0]?.id ?? "",
				warehouseId: whDeleted,
				quantity: 50,
			},
		);

		// pLow has 4 + 6 = 10 active units -> LOW_STOCK (<= 10)
		db._stocks.push(
			{
				workspaceId: WS1,
				variantId: pLow.variants[0]?.id ?? "",
				warehouseId: whActive,
				quantity: 4,
			},
			{
				workspaceId: WS1,
				variantId: pLow.variants[1]?.id ?? "",
				warehouseId: whActive,
				quantity: 6,
			},
		);

		// pIn has 5 + 6 = 11 active units -> IN_STOCK (> 10)
		db._stocks.push(
			{
				workspaceId: WS1,
				variantId: pIn.variants[0]?.id ?? "",
				warehouseId: whActive,
				quantity: 5,
			},
			{
				workspaceId: WS1,
				variantId: pIn.variants[1]?.id ?? "",
				warehouseId: whActive,
				quantity: 6,
			},
		);

		const [outRes, lowRes, inRes] = await Promise.all([
			listProducts(prisma, {
				userId: "u-1",
				workspaceId: WS1,
				query: {
					page: 1,
					pageSize: 20,
					status: "OUT_OF_STOCK",
					sortBy: "createdAt",
					sortDir: "desc",
				},
			}),
			listProducts(prisma, {
				userId: "u-1",
				workspaceId: WS1,
				query: {
					page: 1,
					pageSize: 20,
					status: "LOW_STOCK",
					sortBy: "createdAt",
					sortDir: "desc",
				},
			}),
			listProducts(prisma, {
				userId: "u-1",
				workspaceId: WS1,
				query: {
					page: 1,
					pageSize: 20,
					status: "IN_STOCK",
					sortBy: "createdAt",
					sortDir: "desc",
				},
			}),
		]);

		expect(
			outRes.items.map((i) => ({ name: i.name, stock: i.totalStock })),
		).toEqual([{ name: "Zero Stock", stock: 0 }]);
		expect(
			lowRes.items.map((i) => ({ name: i.name, stock: i.totalStock })),
		).toEqual([{ name: "Low Stock", stock: 10 }]);
		expect(
			inRes.items.map((i) => ({ name: i.name, stock: i.totalStock })),
		).toEqual([{ name: "In Stock", stock: 11 }]);
	});
});
