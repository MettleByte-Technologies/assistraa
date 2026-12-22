import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../../app";
import type { PrismaClient } from "../../generated/prisma/client";
import type { Mailer, PurchaseOrderEmailPayload } from "../../lib/email";
import { FakeImageStorage } from "../../lib/storage/fake-image-storage";
import {
	createImageStorageRegistryFromProviders,
	type ImageStorageRegistry,
} from "../../lib/storage/storage-registry";
import { createPoItem, listPoItems } from "./po-items.service";
import { upsertPoSettings } from "./po-settings.service";
import {
	createPurchaseOrder,
	exportPurchaseOrdersCsv,
	listPurchaseOrders,
} from "./purchase-orders.service";
import {
	createSupplier,
	deleteSupplier,
	listSuppliers,
} from "./suppliers.service";

function makeFakeMailer(): {
	mailer: Mailer;
	sentPoEmails: PurchaseOrderEmailPayload[];
} {
	const sentPoEmails: PurchaseOrderEmailPayload[] = [];
	const mailer: Mailer = {
		async sendOtpEmail() {},
		async sendWelcomeEmail() {},
		async sendPasswordResetEmail() {},
		async sendPasswordChangedEmail() {},
		async sendWorkspaceInvitationEmail() {},
		async sendPurchaseOrderEmail(payload) {
			sentPoEmails.push(payload);
		},
	};
	return { mailer, sentPoEmails };
}

function makeRegistry(): ImageStorageRegistry {
	return createImageStorageRegistryFromProviders(
		"fake",
		new Map([["fake", new FakeImageStorage()]]),
	);
}

function makeInMemoryDb() {
	let seq = 1;
	const nextId = (prefix: string) =>
		`01950000-0000-7000-8000-${String(seq++).padStart(12, "0")}-${prefix}`;

	const workspaces = [
		{ id: "ws-1", orgId: "org-1", createdById: "u-1", deletedAt: null },
	];
	const profiles = [
		{
			userId: "u-1",
			accountType: "ORGANIZATION",
			orgId: "org-1",
		},
	];
	const members = [{ userId: "u-1", orgId: "org-1", role: "ADMIN" }];
	const workspaceMembers: Array<{
		workspaceId: string;
		userId: string;
		role: string;
	}> = [];

	const brands = [{ id: "brand-1", workspaceId: "ws-1", name: "Acme Brand" }];
	const warehouses = [
		{
			id: "wh-1",
			workspaceId: "ws-1",
			name: "Main Warehouse",
			deletedAt: null,
		},
	];
	const suppliers: Array<Record<string, unknown>> = [];
	const poItems: Array<Record<string, unknown>> = [];
	const poSettings: Array<Record<string, unknown>> = [];
	const purchaseOrders: Array<Record<string, unknown>> = [];
	const lineItems: Array<Record<string, unknown>> = [];
	const attachments: Array<Record<string, unknown>> = [];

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
				where: { id?: string; AND?: Array<{ id?: string }> };
			}) => {
				const targetId = where.id ?? where.AND?.[0]?.id;
				return (
					workspaces.find((w) => w.id === targetId && w.deletedAt === null) ??
					null
				);
			},
		},
		workspaceMember: {
			findUnique: async ({
				where,
			}: {
				where: { workspaceId_userId: { workspaceId: string; userId: string } };
			}) =>
				workspaceMembers.find(
					(wm) =>
						wm.workspaceId === where.workspaceId_userId.workspaceId &&
						wm.userId === where.workspaceId_userId.userId,
				) ?? null,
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
		warehouse: {
			findFirst: async ({
				where,
			}: {
				where: { id: string; workspaceId: string };
			}) =>
				warehouses.find(
					(w) =>
						w.id === where.id &&
						w.workspaceId === where.workspaceId &&
						w.deletedAt === null,
				) ?? null,
		},
		supplier: {
			findFirst: async ({ where }: { where: Record<string, unknown> }) => {
				return (
					suppliers.find((s) => {
						if (s.workspaceId !== where.workspaceId) return false;
						if (where.deletedAt === null && s.deletedAt !== null) return false;
						if (where.id && typeof where.id === "string" && s.id !== where.id)
							return false;
						if (Array.isArray(where.OR)) {
							return where.OR.some(
								(cond: Record<string, unknown>) =>
									(cond.nameKey && cond.nameKey === s.nameKey) ||
									(cond.code && cond.code === s.code),
							);
						}
						return true;
					}) ?? null
				);
			},
			findMany: async ({ where }: { where: { workspaceId: string } }) =>
				suppliers.filter(
					(s) => s.workspaceId === where.workspaceId && s.deletedAt === null,
				),
			count: async ({ where }: { where: { workspaceId: string } }) =>
				suppliers.filter(
					(s) => s.workspaceId === where.workspaceId && s.deletedAt === null,
				).length,
			create: async ({ data }: { data: Record<string, unknown> }) => {
				const now = new Date();
				const row = {
					id: nextId("sup"),
					...data,
					defaultWarehouse: null,
					createdAt: now,
					updatedAt: now,
					deletedAt: null,
				};
				suppliers.push(row);
				return row;
			},
			update: async ({
				where,
				data,
			}: {
				where: { id: string };
				data: Record<string, unknown>;
			}) => {
				const row = suppliers.find((s) => s.id === where.id);
				if (!row) throw new Error("not found");
				Object.assign(row, data, { updatedAt: new Date() });
				return row;
			},
		},
		poItem: {
			findFirst: async ({ where }: { where: Record<string, unknown> }) =>
				poItems.find(
					(item) =>
						item.workspaceId === where.workspaceId &&
						item.deletedAt === null &&
						(!where.itemCode || item.itemCode === where.itemCode) &&
						(!where.id || item.id === where.id),
				) ?? null,
			findMany: async ({ where }: { where: { workspaceId: string } }) =>
				poItems
					.filter(
						(i) => i.workspaceId === where.workspaceId && i.deletedAt === null,
					)
					.map((i) => ({ ...i, brand: brands[0] })),
			count: async ({ where }: { where: { workspaceId: string } }) =>
				poItems.filter(
					(i) => i.workspaceId === where.workspaceId && i.deletedAt === null,
				).length,
			create: async ({ data }: { data: Record<string, unknown> }) => {
				const now = new Date();
				const row = {
					id: nextId("item"),
					...data,
					brand: brands[0],
					createdAt: now,
					updatedAt: now,
					deletedAt: null,
				};
				poItems.push(row);
				return row;
			},
		},
		poSettings: {
			findUnique: async ({ where }: { where: { workspaceId: string } }) =>
				poSettings.find((s) => s.workspaceId === where.workspaceId) ?? null,
			upsert: async ({
				where,
				create,
				update,
			}: {
				where: { workspaceId: string };
				create: Record<string, unknown>;
				update: Record<string, unknown>;
			}) => {
				const existing = poSettings.find(
					(s) => s.workspaceId === where.workspaceId,
				);
				if (existing) {
					Object.assign(existing, update, { updatedAt: new Date() });
					return existing;
				}
				const now = new Date();
				const row = {
					id: nextId("set"),
					...create,
					logoAsset: null,
					createdAt: now,
					updatedAt: now,
				};
				poSettings.push(row);
				return row;
			},
			update: async ({
				where,
				data,
			}: {
				where: { id: string };
				data: Record<string, unknown>;
			}) => {
				const existing = poSettings.find((s) => s.id === where.id);
				if (!existing) throw new Error("not found");
				Object.assign(existing, data, { updatedAt: new Date() });
				return existing;
			},
		},
		purchaseOrder: {
			count: async ({
				where,
			}: {
				where: { workspaceId?: string; supplierId?: string };
			}) =>
				purchaseOrders.filter(
					(po) =>
						po.deletedAt === null &&
						(!where.workspaceId || po.workspaceId === where.workspaceId) &&
						(!where.supplierId || po.supplierId === where.supplierId),
				).length,
			findMany: async ({ where }: { where: Record<string, unknown> }) =>
				purchaseOrders
					.filter((po) => {
						if (po.workspaceId !== where.workspaceId || po.deletedAt !== null) {
							return false;
						}
						if (
							where.id &&
							typeof where.id === "object" &&
							"in" in where.id &&
							Array.isArray(where.id.in)
						) {
							return where.id.in.includes(po.id);
						}
						return true;
					})
					.map((po) => ({
						...po,
						supplier: suppliers.find((s) => s.id === po.supplierId),
						warehouse: warehouses.find((w) => w.id === po.warehouseId),
						lineItems: lineItems.filter((li) => li.purchaseOrderId === po.id),
					})),
			create: async ({ data }: { data: Record<string, unknown> }) => {
				const now = new Date();
				const {
					lineItems: liCreate,
					attachments: attCreate,
					...rest
				} = data as {
					lineItems: { create: Array<Record<string, unknown>> };
					attachments: { create: Array<Record<string, unknown>> };
					[key: string]: unknown;
				};
				const poId = nextId("po");
				const row: Record<string, unknown> = {
					id: poId,
					...rest,
					invoiceAmountCents: 0,
					paidAmountCents: 0,
					createdAt: now,
					updatedAt: now,
					deletedAt: null,
				};
				purchaseOrders.push(row);
				const createdLines = liCreate.create.map((li) => {
					const l = { id: nextId("li"), purchaseOrderId: poId, ...li };
					lineItems.push(l);
					return l;
				});
				const createdAtts = attCreate.create.map((a) => {
					const att = { id: nextId("att"), purchaseOrderId: poId, ...a };
					attachments.push(att);
					return att;
				});
				return {
					...row,
					supplier: suppliers.find((s) => s.id === row.supplierId),
					warehouse: warehouses.find((w) => w.id === row.warehouseId),
					lineItems: createdLines,
					attachments: createdAtts,
				};
			},
		},
		$transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
			return fn(db);
		},
	};

	return db as unknown as PrismaClient;
}

describe("purchase-orders module", () => {
	it("rejects unauthenticated requests with 401", async () => {
		const res = await request(app).get(
			"/api/workspaces/01950000-0000-7000-8000-000000000001/purchase-orders",
		);
		expect(res.status).toBe(401);
	});

	it("enforces PO settings precondition, atomically increments PO numbers, sends PDF email, and blocks deleting referenced suppliers", async () => {
		const db = makeInMemoryDb();
		const registry = makeRegistry();
		const { mailer, sentPoEmails } = makeFakeMailer();

		const supplier = await createSupplier(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: {
				name: "Acme Supplier",
				code: "ACME-01",
				email: "orders@acme.test",
				phone: "+1 415 636 5123",
				country: "US",
				currency: "USD",
				isActive: true,
			},
		});

		const suppliersList = await listSuppliers(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			query: { page: 1, pageSize: 20, sortBy: "name", sortOrder: "asc" },
		});
		expect(suppliersList.total).toBe(1);

		const item = await createPoItem(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: {
				name: "Widget Pro",
				brandId: "brand-1",
				itemCode: "ITEM-01",
				sku: "SKU-01",
				cogsCents: 1200,
			},
		});
		const itemsList = await listPoItems(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			query: { page: 1, pageSize: 20, sortBy: "name", sortOrder: "asc" },
		});
		expect(itemsList.total).toBe(1);

		// Precondition: creating PO without settings fails
		await expect(
			createPurchaseOrder(
				db,
				{ registry, mailer },
				{
					userId: "u-1",
					workspaceId: "ws-1",
					input: {
						supplierId: supplier.id,
						supplierEmail: supplier.email,
						warehouseId: "wh-1",
						deliveryAddress: "123 Warehouse Rd",
						poDate: "2026-12-22",
						lineItems: [
							{
								poItemId: item.id,
								itemName: item.name,
								sku: item.sku ?? undefined,
								quantity: 10,
								unitPriceCents: 1200,
							},
						],
						attachments: [],
						shippingCostCents: 0,
						dutyCents: 0,
						otherChargesCents: 0,
						paymentTerms: "NET_30",
						paymentMethod: "BANK_TRANSFER",
						currency: "USD",
						action: "DRAFT",
					},
				},
			),
		).rejects.toThrow("PO & Invoice Settings must be configured");

		// Configure PO Settings
		await upsertPoSettings(db, registry, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: {
				companyName: "Assistra Inc",
				addressLine: "100 Main St",
				poSenderEmail: "po@assistra.test",
				poPrefix: "po-2026-",
				nextPoNumber: 34,
				nextInvoiceNumber: 1,
				defaultCurrency: "USD",
				invoiceTemplateStyle: "MODERN_TEAL",
			},
		});

		// Create & Send PO
		const po1 = await createPurchaseOrder(
			db,
			{ registry, mailer },
			{
				userId: "u-1",
				workspaceId: "ws-1",
				input: {
					supplierId: supplier.id,
					supplierEmail: supplier.email,
					warehouseId: "wh-1",
					deliveryAddress: "123 Warehouse Rd",
					poDate: "2026-12-22",
					lineItems: [
						{
							poItemId: item.id,
							itemName: item.name,
							sku: item.sku ?? undefined,
							quantity: 10,
							unitPriceCents: 1200,
						},
					],
					attachments: [],
					shippingCostCents: 500,
					dutyCents: 0,
					otherChargesCents: 0,
					paymentTerms: "NET_30",
					paymentMethod: "BANK_TRANSFER",
					currency: "USD",
					action: "SEND",
				},
			},
		);

		expect(po1.poNumber).toBe("po-2026-34");
		expect(po1.status).toBe("SENT");
		expect(po1.totalCents).toBe(12500);
		expect(sentPoEmails).toHaveLength(1);
		expect(sentPoEmails[0]?.pdfBuffer?.subarray(0, 4).toString()).toBe("%PDF");

		// Second PO gets incremented number
		const po2 = await createPurchaseOrder(
			db,
			{ registry, mailer },
			{
				userId: "u-1",
				workspaceId: "ws-1",
				input: {
					supplierId: supplier.id,
					supplierEmail: supplier.email,
					warehouseId: "wh-1",
					deliveryAddress: "123 Warehouse Rd",
					poDate: "2026-12-22",
					lineItems: [
						{
							itemName: "Widget Pro",
							quantity: 5,
							unitPriceCents: 1000,
						},
					],
					attachments: [],
					shippingCostCents: 0,
					dutyCents: 0,
					otherChargesCents: 0,
					paymentTerms: "NET_30",
					paymentMethod: "BANK_TRANSFER",
					currency: "USD",
					action: "DRAFT",
				},
			},
		);
		expect(po2.poNumber).toBe("po-2026-35");

		// KPIs & list
		const listRes = await listPurchaseOrders(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			query: { page: 1, pageSize: 20, sortBy: "createdAt", sortOrder: "desc" },
		});
		expect(listRes.hasSettings).toBe(true);
		expect(listRes.total).toBe(2);
		expect(listRes.kpis.unpaidAmountCents).toBe(17500);
		expect(listRes.kpis.inboundUnits).toBe(10); // Only po1 is SENT

		// CSV Export
		const csv = await exportPurchaseOrdersCsv(db, {
			userId: "u-1",
			workspaceId: "ws-1",
			input: { ids: [po1.id] },
		});
		expect(csv).toContain("po-2026-34,Acme Supplier");

		// Supplier deletion blocked when referenced by PO
		await expect(
			deleteSupplier(db, {
				userId: "u-1",
				workspaceId: "ws-1",
				id: supplier.id,
			}),
		).rejects.toThrow("Supplier has existing purchase orders");
	});
});
