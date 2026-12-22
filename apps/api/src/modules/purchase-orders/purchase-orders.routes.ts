import {
	type Router as ExpressRouter,
	type Request,
	type Response,
	Router,
} from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import multer from "multer";
import { defaultMailer, type Mailer } from "../../lib/email";
import type { ImageStorageRegistry } from "../../lib/storage/storage-registry";
import { createPurchaseOrdersController } from "./purchase-orders.controller";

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

const poWriteLimiter = rateLimit({
	windowMs: 60 * 1000,
	limit: 60,
	standardHeaders: true,
	legacyHeaders: false,
	keyGenerator: (req: Request, res: Response) =>
		extractAuthUserId(res.locals) ?? ipKeyGenerator(req.ip ?? "127.0.0.1"),
});

const attachmentUpload = multer({
	storage: multer.memoryStorage(),
	limits: { fileSize: 10 * 1024 * 1024 },
});

export function createPurchaseOrdersRoutes(deps: {
	imageStorageRegistry: ImageStorageRegistry;
	mailer?: Mailer;
}): ExpressRouter {
	const router: ExpressRouter = Router({ mergeParams: true });
	const controller = createPurchaseOrdersController({
		imageStorageRegistry: deps.imageStorageRegistry,
		mailer: deps.mailer ?? defaultMailer,
	});

	// Suppliers
	router.get("/suppliers", controller.listSuppliers);
	router.get("/suppliers/:id", controller.getSupplier);
	router.post("/suppliers", poWriteLimiter, controller.createSupplier);
	router.patch("/suppliers/:id", poWriteLimiter, controller.updateSupplier);
	router.delete("/suppliers/:id", poWriteLimiter, controller.deleteSupplier);

	// PO Items
	router.get("/items", controller.listPoItems);
	router.get("/items/:id", controller.getPoItem);
	router.post("/items", poWriteLimiter, controller.createPoItem);
	router.patch("/items/:id", poWriteLimiter, controller.updatePoItem);
	router.delete("/items/:id", poWriteLimiter, controller.deletePoItem);

	// PO Settings
	router.get("/settings", controller.getPoSettings);
	router.put("/settings", poWriteLimiter, controller.upsertPoSettings);

	// Purchase Orders
	router.post(
		"/attachments",
		poWriteLimiter,
		attachmentUpload.single("file"),
		controller.uploadAttachment,
	);
	router.post("/export-csv", poWriteLimiter, controller.exportCsv);
	router.get("/", controller.listPurchaseOrders);
	router.get("/:id", controller.getPurchaseOrder);
	router.get("/:id/pdf", controller.getPurchaseOrderPdf);
	router.post("/", poWriteLimiter, controller.createPurchaseOrder);
	router.post("/:id/send", poWriteLimiter, controller.sendPurchaseOrder);
	router.patch("/:id", poWriteLimiter, controller.updatePurchaseOrder);
	router.delete("/:id", poWriteLimiter, controller.deletePurchaseOrder);

	return router;
}
