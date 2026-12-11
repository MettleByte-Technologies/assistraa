import {
	type Router as ExpressRouter,
	type Request,
	type Response,
	Router,
} from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import {
	createWarehouseController,
	deleteWarehouseController,
	getWarehouseController,
	listWarehousesController,
	updateWarehouseController,
} from "./warehouses.controller";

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

const warehouseWriteLimiter = rateLimit({
	windowMs: 60 * 1000,
	limit: 60,
	standardHeaders: true,
	legacyHeaders: false,
	keyGenerator: (req: Request, res: Response) =>
		extractAuthUserId(res.locals) ?? ipKeyGenerator(req.ip ?? "127.0.0.1"),
});

export const warehousesRoutes: ExpressRouter = Router({ mergeParams: true });

warehousesRoutes.get("/", listWarehousesController);
warehousesRoutes.get("/:id", getWarehouseController);
warehousesRoutes.post("/", warehouseWriteLimiter, createWarehouseController);
warehousesRoutes.patch(
	"/:id",
	warehouseWriteLimiter,
	updateWarehouseController,
);
warehousesRoutes.delete(
	"/:id",
	warehouseWriteLimiter,
	deleteWarehouseController,
);
