import {
	buildPoKpis,
	buildPurchaseOrdersCsv,
	type CreatePurchaseOrderInput,
	computeLineItemTotalCents,
	computePoTotals,
	type ExportPurchaseOrdersCsvInput,
	formatCents,
	formatPoNumber,
	type PurchaseOrderDetailDto,
	type PurchaseOrderKpiDto,
	type PurchaseOrderListItemDto,
	type PurchaseOrderListQuery,
	type PurchaseOrderListResponseDto,
	type UpdatePurchaseOrderInput,
} from "@workspace/shared";
import type {
	MediaAsset,
	Prisma,
	PrismaClient,
	PurchaseOrder,
	PurchaseOrderAttachment,
	PurchaseOrderLineItem,
} from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import type { Mailer } from "../../lib/email";
import type { ImageStorageRegistry } from "../../lib/storage/storage-registry";
import {
	escapeLikePattern,
	resolveWorkspaceCatalogAccess,
} from "../catalog/catalog-lookup";
import { toMediaAssetDto } from "../media/media.service";
import { generatePurchaseOrderPdf } from "./po-pdf";
import { toPoSettingsDto } from "./po-settings.service";

type PoListRow = PurchaseOrder & {
	supplier: { id: string; name: string };
	warehouse: { id: string; name: string };
	lineItems: Array<{ quantity: number }>;
};

type PoDetailRow = PurchaseOrder & {
	supplier: { id: string; name: string };
	warehouse: {
		id: string;
		name: string;
		contactPerson?: string | null;
		phone?: string | null;
	};
	lineItems: PurchaseOrderLineItem[];
	attachments: Array<
		PurchaseOrderAttachment & {
			mediaAsset: Pick<
				MediaAsset,
				"id" | "provider" | "storageKey" | "width" | "height" | "deletedAt"
			>;
		}
	>;
};

function toDateOnly(d: Date | null): string | null {
	return d ? d.toISOString().slice(0, 10) : null;
}

function toListItemDto(row: PoListRow): PurchaseOrderListItemDto {
	const totalUnits = row.lineItems.reduce((sum, li) => sum + li.quantity, 0);
	return {
		id: row.id,
		workspaceId: row.workspaceId,
		poNumber: row.poNumber,
		supplierId: row.supplierId,
		supplierName: row.supplier.name,
		warehouseId: row.warehouseId,
		warehouseName: row.warehouse.name,
		poDate: row.poDate.toISOString().slice(0, 10),
		expectedDeliveryDate: toDateOnly(row.expectedDeliveryDate),
		subtotalCents: row.subtotalCents,
		totalCents: row.totalCents,
		invoiceAmountCents: row.invoiceAmountCents,
		paidAmountCents: row.paidAmountCents,
		reconStatus: row.reconStatus,
		status: row.status,
		currency: row.currency,
		totalUnits,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
	};
}

function toDetailDto(
	row: PoDetailRow,
	registry: ImageStorageRegistry,
): PurchaseOrderDetailDto {
	const totalUnits = row.lineItems.reduce((sum, li) => sum + li.quantity, 0);
	return {
		id: row.id,
		workspaceId: row.workspaceId,
		poNumber: row.poNumber,
		supplierId: row.supplierId,
		supplierName: row.supplier.name,
		supplierEmail: row.supplierEmail,
		supplierContact: row.supplierContact,
		warehouseId: row.warehouseId,
		warehouseName: row.warehouse.name,
		deliveryAddress: row.deliveryAddress,
		poDate: row.poDate.toISOString().slice(0, 10),
		expectedDeliveryDate: toDateOnly(row.expectedDeliveryDate),
		internalNotes: row.internalNotes,
		supplierNotes: row.supplierNotes,
		shippingCostCents: row.shippingCostCents,
		shippingMethod: row.shippingMethod,
		dutyCents: row.dutyCents,
		otherChargesCents: row.otherChargesCents,
		subtotalCents: row.subtotalCents,
		totalCents: row.totalCents,
		invoiceAmountCents: row.invoiceAmountCents,
		paidAmountCents: row.paidAmountCents,
		paymentTerms: row.paymentTerms,
		paymentMethod: row.paymentMethod,
		paymentDueDate: toDateOnly(row.paymentDueDate),
		currency: row.currency,
		status: row.status,
		reconStatus: row.reconStatus,
		sentAt: row.sentAt ? row.sentAt.toISOString() : null,
		totalUnits,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
		lineItems: row.lineItems.map((li) => ({
			id: li.id,
			poItemId: li.poItemId,
			itemName: li.itemName,
			sku: li.sku,
			quantity: li.quantity,
			unitPriceCents: li.unitPriceCents,
			totalCents: li.totalCents,
			position: li.position,
		})),
		attachments: row.attachments.map((att) => ({
			id: att.id,
			mediaAssetId: att.mediaAssetId,
			fileName: att.fileName,
			url: toMediaAssetDto(att.mediaAsset, registry)?.url ?? null,
		})),
	};
}

function getQuarterAndMonthBounds(now: Date) {
	const year = now.getUTCFullYear();
	const month = now.getUTCMonth();
	const quarterStartMonth = Math.floor(month / 3) * 3;
	const quarterStart = new Date(Date.UTC(year, quarterStartMonth, 1));
	const thisMonthStart = new Date(Date.UTC(year, month, 1));
	const nextMonthStart = new Date(Date.UTC(year, month + 1, 1));
	const lastMonthStart = new Date(Date.UTC(year, month - 1, 1));
	return { quarterStart, thisMonthStart, nextMonthStart, lastMonthStart };
}

async function computeWorkspaceKpis(
	db: PrismaClient,
	workspaceId: string,
	now = new Date(),
): Promise<PurchaseOrderKpiDto> {
	const { quarterStart, thisMonthStart, nextMonthStart, lastMonthStart } =
		getQuarterAndMonthBounds(now);

	const activePos = await db.purchaseOrder.findMany({
		where: { workspaceId, deletedAt: null },
		select: {
			poDate: true,
			totalCents: true,
			paidAmountCents: true,
			invoiceAmountCents: true,
			status: true,
			lineItems: { select: { quantity: true } },
		},
	});

	let totalPosThisQuarter = 0;
	let totalValueThisMonthCents = 0;
	let totalValueLastMonthCents = 0;
	let awaitingInvoiceCount = 0;
	let unpaidAmountCents = 0;
	let unpaidCount = 0;
	let inboundUnits = 0;
	let pendingShipmentsCount = 0;

	for (const po of activePos) {
		if (po.poDate >= quarterStart) {
			totalPosThisQuarter += 1;
		}
		if (po.poDate >= thisMonthStart && po.poDate < nextMonthStart) {
			totalValueThisMonthCents += po.totalCents;
		} else if (po.poDate >= lastMonthStart && po.poDate < thisMonthStart) {
			totalValueLastMonthCents += po.totalCents;
		}
		if (po.status !== "DRAFT" && po.invoiceAmountCents === 0) {
			awaitingInvoiceCount += 1;
		}
		const remaining = Math.max(0, po.totalCents - po.paidAmountCents);
		if (po.status !== "PAID" && remaining > 0) {
			unpaidAmountCents += remaining;
			unpaidCount += 1;
		}
		if (po.status === "SENT" || po.status === "CONFIRMED") {
			pendingShipmentsCount += 1;
			for (const li of po.lineItems) {
				inboundUnits += li.quantity;
			}
		}
	}

	return buildPoKpis({
		totalPosThisQuarter,
		totalValueThisMonthCents,
		totalValueLastMonthCents,
		awaitingInvoiceCount,
		unpaidAmountCents,
		unpaidCount,
		inboundUnits,
		pendingShipmentsCount,
	});
}

async function validatePoReferences(
	db: PrismaClient,
	workspaceId: string,
	params: {
		supplierId?: string;
		warehouseId?: string;
		attachmentAssetIds?: string[];
	},
): Promise<void> {
	if (params.supplierId) {
		const supplier = await db.supplier.findFirst({
			where: { id: params.supplierId, workspaceId, deletedAt: null },
			select: { id: true },
		});
		if (!supplier) {
			throw new AppError(400, "Supplier not found in workspace");
		}
	}
	if (params.warehouseId) {
		const warehouse = await db.warehouse.findFirst({
			where: { id: params.warehouseId, workspaceId, deletedAt: null },
			select: { id: true },
		});
		if (!warehouse) {
			throw new AppError(400, "Warehouse not found in workspace");
		}
	}
	if (params.attachmentAssetIds && params.attachmentAssetIds.length > 0) {
		const assets = await db.mediaAsset.findMany({
			where: {
				id: { in: params.attachmentAssetIds },
				workspaceId,
				deletedAt: null,
			},
			select: { id: true },
		});
		if (assets.length !== params.attachmentAssetIds.length) {
			throw new AppError(400, "One or more attachments not found in workspace");
		}
	}
}

export async function listPurchaseOrders(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		query: PurchaseOrderListQuery;
	},
): Promise<PurchaseOrderListResponseDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:read",
	);

	const escapedSearch = params.query.search
		? escapeLikePattern(params.query.search)
		: undefined;

	const poDateFilter: Prisma.DateTimeFilter | undefined =
		params.query.dateFrom || params.query.dateTo
			? {
					...(params.query.dateFrom
						? { gte: new Date(`${params.query.dateFrom}T00:00:00.000Z`) }
						: {}),
					...(params.query.dateTo
						? { lte: new Date(`${params.query.dateTo}T00:00:00.000Z`) }
						: {}),
				}
			: undefined;

	const where: Prisma.PurchaseOrderWhereInput = {
		workspaceId: workspace.id,
		deletedAt: null,
		...(params.query.status ? { status: params.query.status } : {}),
		...(poDateFilter ? { poDate: poDateFilter } : {}),
		...(escapedSearch
			? {
					OR: [
						{ poNumber: { contains: escapedSearch, mode: "insensitive" } },
						{
							supplier: {
								name: { contains: escapedSearch, mode: "insensitive" },
							},
						},
						{
							warehouse: {
								name: { contains: escapedSearch, mode: "insensitive" },
							},
						},
					],
				}
			: {}),
	};

	const primaryOrderBy: Prisma.PurchaseOrderOrderByWithRelationInput =
		params.query.sortBy === "poNumber"
			? { poNumber: params.query.sortOrder }
			: params.query.sortBy === "poDate"
				? { poDate: params.query.sortOrder }
				: params.query.sortBy === "totalCents"
					? { totalCents: params.query.sortOrder }
					: { createdAt: params.query.sortOrder };

	const { page, pageSize } = params.query;
	const [rows, total, kpis, settings] = await Promise.all([
		db.purchaseOrder.findMany({
			where,
			include: {
				supplier: { select: { id: true, name: true } },
				warehouse: { select: { id: true, name: true } },
				lineItems: { select: { quantity: true } },
			},
			orderBy: [primaryOrderBy, { id: "asc" }],
			skip: (page - 1) * pageSize,
			take: pageSize,
		}),
		db.purchaseOrder.count({ where }),
		computeWorkspaceKpis(db, workspace.id),
		db.poSettings.findUnique({
			where: { workspaceId: workspace.id },
			select: { id: true },
		}),
	]);

	return {
		items: rows.map(toListItemDto),
		page,
		pageSize,
		total,
		kpis,
		hasSettings: Boolean(settings),
	};
}

export async function getPurchaseOrder(
	db: PrismaClient,
	registry: ImageStorageRegistry,
	params: { userId: string; workspaceId: string; id: string },
): Promise<PurchaseOrderDetailDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:read",
	);

	const row = await db.purchaseOrder.findFirst({
		where: { id: params.id, workspaceId: workspace.id, deletedAt: null },
		include: {
			supplier: { select: { id: true, name: true } },
			warehouse: { select: { id: true, name: true } },
			lineItems: { orderBy: { position: "asc" } },
			attachments: { include: { mediaAsset: true } },
		},
	});

	if (!row) {
		throw new AppError(404, "Purchase order not found");
	}
	return toDetailDto(row, registry);
}

export async function createPurchaseOrder(
	db: PrismaClient,
	deps: { registry: ImageStorageRegistry; mailer: Mailer },
	params: {
		userId: string;
		workspaceId: string;
		input: CreatePurchaseOrderInput;
	},
): Promise<PurchaseOrderDetailDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:write",
	);

	await validatePoReferences(db, workspace.id, {
		supplierId: params.input.supplierId,
		warehouseId: params.input.warehouseId,
		attachmentAssetIds: params.input.attachments.map((a) => a.mediaAssetId),
	});

	const { subtotalCents, totalCents } = computePoTotals({
		lineItems: params.input.lineItems,
		shippingCostCents: params.input.shippingCostCents,
		dutyCents: params.input.dutyCents,
		otherChargesCents: params.input.otherChargesCents,
	});

	const isSend = params.input.action === "SEND";

	const created = await db.$transaction(async (tx) => {
		const settings = await tx.poSettings.findUnique({
			where: { workspaceId: workspace.id },
			include: { logoAsset: true },
		});
		if (!settings) {
			throw new AppError(
				400,
				"PO & Invoice Settings must be configured before creating a purchase order.",
				"PO_SETTINGS_REQUIRED",
			);
		}

		const seq = settings.nextPoNumber;
		const poNumber = formatPoNumber(settings.poPrefix, seq);

		await tx.poSettings.update({
			where: { id: settings.id },
			data: { nextPoNumber: seq + 1 },
		});

		const row = await tx.purchaseOrder.create({
			data: {
				workspaceId: workspace.id,
				poNumber,
				supplierId: params.input.supplierId,
				supplierEmail: params.input.supplierEmail || null,
				supplierContact: params.input.supplierContact ?? null,
				warehouseId: params.input.warehouseId,
				deliveryAddress: params.input.deliveryAddress,
				poDate: new Date(`${params.input.poDate}T00:00:00.000Z`),
				expectedDeliveryDate: params.input.expectedDeliveryDate
					? new Date(`${params.input.expectedDeliveryDate}T00:00:00.000Z`)
					: null,
				internalNotes: params.input.internalNotes ?? null,
				supplierNotes: params.input.supplierNotes ?? null,
				shippingCostCents: params.input.shippingCostCents,
				shippingMethod: params.input.shippingMethod ?? null,
				dutyCents: params.input.dutyCents,
				otherChargesCents: params.input.otherChargesCents,
				subtotalCents,
				totalCents,
				paymentTerms: params.input.paymentTerms,
				paymentMethod: params.input.paymentMethod,
				paymentDueDate: params.input.paymentDueDate
					? new Date(`${params.input.paymentDueDate}T00:00:00.000Z`)
					: null,
				currency: params.input.currency,
				status: isSend ? "SENT" : "DRAFT",
				reconStatus: "AWAITING",
				sentAt: isSend ? new Date() : null,
				createdById: params.userId,
				lineItems: {
					create: params.input.lineItems.map((li, index) => ({
						poItemId: li.poItemId ?? null,
						itemName: li.itemName,
						sku: li.sku ?? null,
						quantity: li.quantity,
						unitPriceCents: li.unitPriceCents,
						totalCents: computeLineItemTotalCents(
							li.quantity,
							li.unitPriceCents,
						),
						position: index,
					})),
				},
				attachments: {
					create: params.input.attachments.map((att) => ({
						mediaAssetId: att.mediaAssetId,
						fileName: att.fileName,
					})),
				},
			},
			include: {
				supplier: { select: { id: true, name: true } },
				warehouse: {
					select: { id: true, name: true, contactPerson: true, phone: true },
				},
				lineItems: { orderBy: { position: "asc" } },
				attachments: { include: { mediaAsset: true } },
			},
		});

		return { row, settings };
	});

	const detail = toDetailDto(created.row, deps.registry);

	if (isSend && detail.supplierEmail) {
		const settingsDto = toPoSettingsDto(created.settings, deps.registry);
		const pdfBuffer = await generatePurchaseOrderPdf({
			po: detail,
			settings: settingsDto,
			warehouseContact: {
				contactPerson: created.row.warehouse.contactPerson ?? null,
				phone: created.row.warehouse.phone ?? null,
			},
		});
		await deps.mailer.sendPurchaseOrderEmail({
			to: detail.supplierEmail,
			cc: settingsDto.ccTeamPo,
			bcc: settingsDto.bccAll,
			replyTo: settingsDto.poSenderEmail,
			poNumber: detail.poNumber,
			companyName: settingsDto.companyName,
			supplierName: detail.supplierName,
			totalFormatted:
				detail.currency === "USD"
					? formatCents(detail.totalCents)
					: `${detail.currency} ${(detail.totalCents / 100).toFixed(2)}`,
			poDate: detail.poDate,
			supplierNotes: detail.supplierNotes,
			pdfBuffer,
		});
	}

	return detail;
}

export async function updatePurchaseOrder(
	db: PrismaClient,
	registry: ImageStorageRegistry,
	params: {
		userId: string;
		workspaceId: string;
		id: string;
		input: UpdatePurchaseOrderInput;
	},
): Promise<PurchaseOrderDetailDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:write",
	);

	const existing = await db.purchaseOrder.findFirst({
		where: { id: params.id, workspaceId: workspace.id, deletedAt: null },
		include: { lineItems: { orderBy: { position: "asc" } } },
	});
	if (!existing) {
		throw new AppError(404, "Purchase order not found");
	}

	await validatePoReferences(db, workspace.id, {
		supplierId: params.input.supplierId,
		warehouseId: params.input.warehouseId,
		attachmentAssetIds: params.input.attachments?.map((a) => a.mediaAssetId),
	});

	const nextLineItems =
		params.input.lineItems ??
		existing.lineItems.map((li) => ({
			poItemId: li.poItemId,
			itemName: li.itemName,
			sku: li.sku ?? undefined,
			quantity: li.quantity,
			unitPriceCents: li.unitPriceCents,
		}));

	const { subtotalCents, totalCents } = computePoTotals({
		lineItems: nextLineItems,
		shippingCostCents:
			params.input.shippingCostCents ?? existing.shippingCostCents,
		dutyCents: params.input.dutyCents ?? existing.dutyCents,
		otherChargesCents:
			params.input.otherChargesCents ?? existing.otherChargesCents,
	});

	const updated = await db.$transaction(async (tx) => {
		if (params.input.lineItems) {
			await tx.purchaseOrderLineItem.deleteMany({
				where: { purchaseOrderId: existing.id },
			});
		}
		if (params.input.attachments) {
			await tx.purchaseOrderAttachment.deleteMany({
				where: { purchaseOrderId: existing.id },
			});
		}

		return tx.purchaseOrder.update({
			where: { id: existing.id },
			data: {
				...(params.input.supplierId !== undefined
					? { supplierId: params.input.supplierId }
					: {}),
				...(params.input.supplierEmail !== undefined
					? { supplierEmail: params.input.supplierEmail || null }
					: {}),
				...(params.input.supplierContact !== undefined
					? { supplierContact: params.input.supplierContact ?? null }
					: {}),
				...(params.input.warehouseId !== undefined
					? { warehouseId: params.input.warehouseId }
					: {}),
				...(params.input.deliveryAddress !== undefined
					? { deliveryAddress: params.input.deliveryAddress }
					: {}),
				...(params.input.poDate !== undefined
					? { poDate: new Date(`${params.input.poDate}T00:00:00.000Z`) }
					: {}),
				...(params.input.expectedDeliveryDate !== undefined
					? {
							expectedDeliveryDate: params.input.expectedDeliveryDate
								? new Date(`${params.input.expectedDeliveryDate}T00:00:00.000Z`)
								: null,
						}
					: {}),
				...(params.input.internalNotes !== undefined
					? { internalNotes: params.input.internalNotes ?? null }
					: {}),
				...(params.input.supplierNotes !== undefined
					? { supplierNotes: params.input.supplierNotes ?? null }
					: {}),
				...(params.input.shippingCostCents !== undefined
					? { shippingCostCents: params.input.shippingCostCents }
					: {}),
				...(params.input.shippingMethod !== undefined
					? { shippingMethod: params.input.shippingMethod }
					: {}),
				...(params.input.dutyCents !== undefined
					? { dutyCents: params.input.dutyCents }
					: {}),
				...(params.input.otherChargesCents !== undefined
					? { otherChargesCents: params.input.otherChargesCents }
					: {}),
				...(params.input.paymentTerms !== undefined
					? { paymentTerms: params.input.paymentTerms }
					: {}),
				...(params.input.paymentMethod !== undefined
					? { paymentMethod: params.input.paymentMethod }
					: {}),
				...(params.input.paymentDueDate !== undefined
					? {
							paymentDueDate: params.input.paymentDueDate
								? new Date(`${params.input.paymentDueDate}T00:00:00.000Z`)
								: null,
						}
					: {}),
				...(params.input.currency !== undefined
					? { currency: params.input.currency }
					: {}),
				...(params.input.status !== undefined
					? { status: params.input.status }
					: {}),
				...(params.input.reconStatus !== undefined
					? { reconStatus: params.input.reconStatus }
					: {}),
				subtotalCents,
				totalCents,
				...(params.input.lineItems
					? {
							lineItems: {
								create: params.input.lineItems.map((li, index) => ({
									poItemId: li.poItemId ?? null,
									itemName: li.itemName,
									sku: li.sku ?? null,
									quantity: li.quantity,
									unitPriceCents: li.unitPriceCents,
									totalCents: computeLineItemTotalCents(
										li.quantity,
										li.unitPriceCents,
									),
									position: index,
								})),
							},
						}
					: {}),
				...(params.input.attachments
					? {
							attachments: {
								create: params.input.attachments.map((att) => ({
									mediaAssetId: att.mediaAssetId,
									fileName: att.fileName,
								})),
							},
						}
					: {}),
			},
			include: {
				supplier: { select: { id: true, name: true } },
				warehouse: { select: { id: true, name: true } },
				lineItems: { orderBy: { position: "asc" } },
				attachments: { include: { mediaAsset: true } },
			},
		});
	});

	return toDetailDto(updated, registry);
}

export async function sendPurchaseOrder(
	db: PrismaClient,
	deps: { registry: ImageStorageRegistry; mailer: Mailer },
	params: { userId: string; workspaceId: string; id: string },
): Promise<PurchaseOrderDetailDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:write",
	);

	const [row, settings] = await Promise.all([
		db.purchaseOrder.findFirst({
			where: { id: params.id, workspaceId: workspace.id, deletedAt: null },
			include: {
				supplier: { select: { id: true, name: true } },
				warehouse: {
					select: { id: true, name: true, contactPerson: true, phone: true },
				},
				lineItems: { orderBy: { position: "asc" } },
				attachments: { include: { mediaAsset: true } },
			},
		}),
		db.poSettings.findUnique({
			where: { workspaceId: workspace.id },
			include: { logoAsset: true },
		}),
	]);

	if (!row) {
		throw new AppError(404, "Purchase order not found");
	}
	if (!settings) {
		throw new AppError(400, "PO & Invoice Settings must be configured first");
	}
	if (!row.supplierEmail) {
		throw new AppError(
			400,
			"Supplier email is required to send purchase order",
		);
	}

	const updated = await db.purchaseOrder.update({
		where: { id: row.id },
		data: {
			status: row.status === "DRAFT" ? "SENT" : row.status,
			sentAt: new Date(),
		},
		include: {
			supplier: { select: { id: true, name: true } },
			warehouse: {
				select: { id: true, name: true, contactPerson: true, phone: true },
			},
			lineItems: { orderBy: { position: "asc" } },
			attachments: { include: { mediaAsset: true } },
		},
	});

	const detail = toDetailDto(updated, deps.registry);
	const settingsDto = toPoSettingsDto(settings, deps.registry);
	const pdfBuffer = await generatePurchaseOrderPdf({
		po: detail,
		settings: settingsDto,
		warehouseContact: {
			contactPerson: updated.warehouse.contactPerson ?? null,
			phone: updated.warehouse.phone ?? null,
		},
	});

	await deps.mailer.sendPurchaseOrderEmail({
		to: row.supplierEmail,
		cc: settingsDto.ccTeamPo,
		bcc: settingsDto.bccAll,
		replyTo: settingsDto.poSenderEmail,
		poNumber: detail.poNumber,
		companyName: settingsDto.companyName,
		supplierName: detail.supplierName,
		totalFormatted:
			detail.currency === "USD"
				? formatCents(detail.totalCents)
				: `${detail.currency} ${(detail.totalCents / 100).toFixed(2)}`,
		poDate: detail.poDate,
		supplierNotes: detail.supplierNotes,
		pdfBuffer,
	});

	return detail;
}

export async function getPurchaseOrderPdfBuffer(
	db: PrismaClient,
	registry: ImageStorageRegistry,
	params: { userId: string; workspaceId: string; id: string },
): Promise<{ poNumber: string; buffer: Buffer }> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:read",
	);

	const [row, settings] = await Promise.all([
		db.purchaseOrder.findFirst({
			where: { id: params.id, workspaceId: workspace.id, deletedAt: null },
			include: {
				supplier: { select: { id: true, name: true } },
				warehouse: {
					select: { id: true, name: true, contactPerson: true, phone: true },
				},
				lineItems: { orderBy: { position: "asc" } },
				attachments: { include: { mediaAsset: true } },
			},
		}),
		db.poSettings.findUnique({
			where: { workspaceId: workspace.id },
			include: { logoAsset: true },
		}),
	]);

	if (!row) {
		throw new AppError(404, "Purchase order not found");
	}

	const detail = toDetailDto(row, registry);
	const settingsDto = settings ? toPoSettingsDto(settings, registry) : null;
	const buffer = await generatePurchaseOrderPdf({
		po: detail,
		settings: settingsDto,
	});

	return { poNumber: detail.poNumber, buffer };
}

export async function deletePurchaseOrder(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; id: string },
): Promise<{ id: string }> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:write",
	);

	const existing = await db.purchaseOrder.findFirst({
		where: { id: params.id, workspaceId: workspace.id, deletedAt: null },
		select: { id: true },
	});
	if (!existing) {
		throw new AppError(404, "Purchase order not found");
	}

	await db.purchaseOrder.update({
		where: { id: existing.id },
		data: { deletedAt: new Date() },
	});

	return { id: existing.id };
}

export async function exportPurchaseOrdersCsv(
	db: PrismaClient,
	params: {
		userId: string;
		workspaceId: string;
		input: ExportPurchaseOrdersCsvInput;
	},
): Promise<string> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:read",
	);

	const rows = await db.purchaseOrder.findMany({
		where: {
			workspaceId: workspace.id,
			deletedAt: null,
			id: { in: params.input.ids },
		},
		include: {
			supplier: { select: { id: true, name: true } },
			warehouse: { select: { id: true, name: true } },
			lineItems: { select: { quantity: true } },
		},
		orderBy: { createdAt: "desc" },
	});

	return buildPurchaseOrdersCsv(rows.map(toListItemDto));
}
