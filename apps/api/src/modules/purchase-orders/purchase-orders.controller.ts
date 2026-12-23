import {
	createPoItemSchema,
	createPurchaseOrderSchema,
	createSupplierSchema,
	exportPurchaseOrdersCsvSchema,
	poItemIdParamSchema,
	poItemListQuerySchema,
	purchaseOrderIdParamSchema,
	purchaseOrderListQuerySchema,
	supplierIdParamSchema,
	supplierListQuerySchema,
	updatePoItemSchema,
	updatePurchaseOrderSchema,
	updateSupplierSchema,
	upsertPoSettingsSchema,
	workspaceIdParamSchema,
} from "@workspace/shared";
import type { Request, Response } from "express";
import type { Mailer } from "../../lib/email";
import { prisma } from "../../lib/prisma";
import { sendSuccess } from "../../lib/response";
import type { ImageStorageRegistry } from "../../lib/storage/storage-registry";
import { generateUuidV7 } from "../../lib/uuid";
import type { AuthLocals } from "../../types/auth-locals";
import { resolveWorkspaceCatalogAccess } from "../catalog/catalog-lookup";
import {
	createPoItem,
	deletePoItem,
	getPoItem,
	listPoItems,
	updatePoItem,
} from "./po-items.service";
import { getPoSettings, upsertPoSettings } from "./po-settings.service";
import {
	createPurchaseOrder,
	deletePurchaseOrder,
	exportPurchaseOrdersCsv,
	getPurchaseOrder,
	getPurchaseOrderPdfBuffer,
	listPurchaseOrders,
	sendPurchaseOrder,
	updatePurchaseOrder,
} from "./purchase-orders.service";
import {
	createSupplier,
	deleteSupplier,
	getSupplier,
	listSuppliers,
	updateSupplier,
} from "./suppliers.service";

export function createPurchaseOrdersController(deps: {
	imageStorageRegistry: ImageStorageRegistry;
	mailer: Mailer;
}) {
	return {
		// Suppliers
		async listSuppliers(req: Request, res: Response<unknown, AuthLocals>) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const query = supplierListQuerySchema.parse(req.query);
			const result = await listSuppliers(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				query,
			});
			sendSuccess(res, result);
		},

		async getSupplier(req: Request, res: Response<unknown, AuthLocals>) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const { id } = supplierIdParamSchema.parse(req.params);
			const supplier = await getSupplier(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				id,
			});
			sendSuccess(res, { supplier });
		},

		async createSupplier(req: Request, res: Response<unknown, AuthLocals>) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const input = createSupplierSchema.parse(req.body);
			const supplier = await createSupplier(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				input,
			});
			sendSuccess(res, { supplier }, 201);
		},

		async updateSupplier(req: Request, res: Response<unknown, AuthLocals>) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const { id } = supplierIdParamSchema.parse(req.params);
			const input = updateSupplierSchema.parse(req.body);
			const supplier = await updateSupplier(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				id,
				input,
			});
			sendSuccess(res, { supplier });
		},

		async deleteSupplier(req: Request, res: Response<unknown, AuthLocals>) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const { id } = supplierIdParamSchema.parse(req.params);
			const result = await deleteSupplier(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				id,
			});
			sendSuccess(res, result);
		},

		// PO Items
		async listPoItems(req: Request, res: Response<unknown, AuthLocals>) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const query = poItemListQuerySchema.parse(req.query);
			const result = await listPoItems(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				query,
			});
			sendSuccess(res, result);
		},

		async getPoItem(req: Request, res: Response<unknown, AuthLocals>) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const { id } = poItemIdParamSchema.parse(req.params);
			const item = await getPoItem(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				id,
			});
			sendSuccess(res, { item });
		},

		async createPoItem(req: Request, res: Response<unknown, AuthLocals>) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const input = createPoItemSchema.parse(req.body);
			const item = await createPoItem(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				input,
			});
			sendSuccess(res, { item }, 201);
		},

		async updatePoItem(req: Request, res: Response<unknown, AuthLocals>) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const { id } = poItemIdParamSchema.parse(req.params);
			const input = updatePoItemSchema.parse(req.body);
			const item = await updatePoItem(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				id,
				input,
			});
			sendSuccess(res, { item });
		},

		async deletePoItem(req: Request, res: Response<unknown, AuthLocals>) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const { id } = poItemIdParamSchema.parse(req.params);
			const result = await deletePoItem(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				id,
			});
			sendSuccess(res, result);
		},

		// PO Settings
		async getPoSettings(req: Request, res: Response<unknown, AuthLocals>) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const settings = await getPoSettings(prisma, deps.imageStorageRegistry, {
				userId: res.locals.authUser.id,
				workspaceId,
			});
			sendSuccess(res, { settings });
		},

		async upsertPoSettings(req: Request, res: Response<unknown, AuthLocals>) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const input = upsertPoSettingsSchema.parse(req.body);
			const settings = await upsertPoSettings(
				prisma,
				deps.imageStorageRegistry,
				{
					userId: res.locals.authUser.id,
					workspaceId,
					input,
				},
			);
			sendSuccess(res, { settings });
		},

		// Purchase Orders
		async listPurchaseOrders(req: Request, res: Response<unknown, AuthLocals>) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const query = purchaseOrderListQuerySchema.parse(req.query);
			const result = await listPurchaseOrders(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				query,
			});
			sendSuccess(res, result);
		},

		async getPurchaseOrder(req: Request, res: Response<unknown, AuthLocals>) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const { id } = purchaseOrderIdParamSchema.parse(req.params);
			const purchaseOrder = await getPurchaseOrder(
				prisma,
				deps.imageStorageRegistry,
				{
					userId: res.locals.authUser.id,
					workspaceId,
					id,
				},
			);
			sendSuccess(res, { purchaseOrder });
		},

		async createPurchaseOrder(
			req: Request,
			res: Response<unknown, AuthLocals>,
		) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const input = createPurchaseOrderSchema.parse(req.body);
			const purchaseOrder = await createPurchaseOrder(
				prisma,
				{ registry: deps.imageStorageRegistry, mailer: deps.mailer },
				{
					userId: res.locals.authUser.id,
					workspaceId,
					input,
				},
			);
			sendSuccess(res, { purchaseOrder }, 201);
		},

		async updatePurchaseOrder(
			req: Request,
			res: Response<unknown, AuthLocals>,
		) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const { id } = purchaseOrderIdParamSchema.parse(req.params);
			const input = updatePurchaseOrderSchema.parse(req.body);
			const purchaseOrder = await updatePurchaseOrder(
				prisma,
				deps.imageStorageRegistry,
				{
					userId: res.locals.authUser.id,
					workspaceId,
					id,
					input,
				},
			);
			sendSuccess(res, { purchaseOrder });
		},

		async deletePurchaseOrder(
			req: Request,
			res: Response<unknown, AuthLocals>,
		) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const { id } = purchaseOrderIdParamSchema.parse(req.params);
			const result = await deletePurchaseOrder(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				id,
			});
			sendSuccess(res, result);
		},

		async sendPurchaseOrder(req: Request, res: Response<unknown, AuthLocals>) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const { id } = purchaseOrderIdParamSchema.parse(req.params);
			const purchaseOrder = await sendPurchaseOrder(
				prisma,
				{ registry: deps.imageStorageRegistry, mailer: deps.mailer },
				{
					userId: res.locals.authUser.id,
					workspaceId,
					id,
				},
			);
			sendSuccess(res, { purchaseOrder });
		},

		async getPurchaseOrderPdf(
			req: Request,
			res: Response<unknown, AuthLocals>,
		) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const { id } = purchaseOrderIdParamSchema.parse(req.params);
			const { poNumber, buffer } = await getPurchaseOrderPdfBuffer(
				prisma,
				deps.imageStorageRegistry,
				{
					userId: res.locals.authUser.id,
					workspaceId,
					id,
				},
			);
			res.setHeader("Content-Type", "application/pdf");
			res.setHeader(
				"Content-Disposition",
				`inline; filename="${poNumber}.pdf"`,
			);
			res.send(buffer);
		},

		async exportCsv(req: Request, res: Response<unknown, AuthLocals>) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const input = exportPurchaseOrdersCsvSchema.parse(req.body);
			const csv = await exportPurchaseOrdersCsv(prisma, {
				userId: res.locals.authUser.id,
				workspaceId,
				input,
			});
			res.setHeader("Content-Type", "text/csv; charset=utf-8");
			res.setHeader(
				"Content-Disposition",
				'attachment; filename="purchase-orders.csv"',
			);
			res.send(csv);
		},

		async uploadAttachment(req: Request, res: Response<unknown, AuthLocals>) {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const workspace = await resolveWorkspaceCatalogAccess(
				prisma,
				res.locals.authUser.id,
				workspaceId,
				"purchase-order:write",
			);
			const file = req.file;
			if (!file || file.size === 0) {
				res.status(400).json({
					success: false,
					error: { code: "VALIDATION_ERROR", message: "File is required" },
				});
				return;
			}
			const storage = deps.imageStorageRegistry.getActive();
			const ext = file.originalname.includes(".")
				? file.originalname.slice(file.originalname.lastIndexOf("."))
				: "";
			const storageKey = `/workspaces/${workspace.id}/po-attachments/${generateUuidV7()}${ext}`;
			const uploaded = await storage.upload({
				key: storageKey,
				data: file.buffer,
				contentType: (file.mimetype ||
					"application/octet-stream") as Parameters<
					typeof storage.upload
				>[0]["contentType"],
			});
			const asset = await prisma.mediaAsset.create({
				data: {
					workspaceId: workspace.id,
					provider: storage.provider,
					storageKey,
					providerFileId: uploaded.providerFileId,
					mimeType: file.mimetype || "application/octet-stream",
					sizeBytes: file.size,
					createdById: res.locals.authUser.id,
				},
			});
			sendSuccess(
				res,
				{
					attachment: {
						mediaAssetId: asset.id,
						fileName: file.originalname,
					},
				},
				201,
			);
		},
	};
}
