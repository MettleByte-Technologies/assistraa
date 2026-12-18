import {
	type Router as ExpressRouter,
	type Request,
	type Response,
	Router,
} from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import {
	bulkDeleteInventoryController,
	bulkUpdateInventoryController,
	exportInventoryCsvController,
	listInventoryRowsController,
	updateInventoryStockController,
} from "./inventory.controller";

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

const inventoryWriteLimiter = rateLimit({
	windowMs: 60 * 1000,
	limit: 60,
	standardHeaders: true,
	legacyHeaders: false,
	keyGenerator: (req: Request, res: Response) =>
		extractAuthUserId(res.locals) ?? ipKeyGenerator(req.ip ?? "127.0.0.1"),
});

export const inventoryRoutes: ExpressRouter = Router({ mergeParams: true });

inventoryRoutes.get("/", listInventoryRowsController);
inventoryRoutes.get("/export", exportInventoryCsvController);
inventoryRoutes.post(
	"/bulk/update",
	inventoryWriteLimiter,
	bulkUpdateInventoryController,
);
inventoryRoutes.post(
	"/bulk/delete",
	inventoryWriteLimiter,
	bulkDeleteInventoryController,
);
inventoryRoutes.patch(
	"/:variantId",
	inventoryWriteLimiter,
	updateInventoryStockController,
);
