import express, {
	type Router as ExpressRouter,
	type Request,
	type Response,
	Router,
} from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import type { ImageStorageRegistry } from "../../lib/storage/storage-registry";
import { createProductsControllers } from "./products.controller";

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

const productWriteLimiter = rateLimit({
	windowMs: 60 * 1000,
	limit: 60,
	standardHeaders: true,
	legacyHeaders: false,
	keyGenerator: (req: Request, res: Response) =>
		extractAuthUserId(res.locals) ?? ipKeyGenerator(req.ip ?? "127.0.0.1"),
});

export function createProductsRoutes(
	storageRegistry: ImageStorageRegistry,
): ExpressRouter {
	const router: ExpressRouter = Router({ mergeParams: true });
	const controllers = createProductsControllers(storageRegistry);

	const productJsonParser = express.json({ limit: "256kb" });

	router.get("/", controllers.list);
	router.get("/skus", controllers.listSkus);
	router.post(
		"/bulk/delete",
		productJsonParser,
		productWriteLimiter,
		controllers.bulkRemove,
	);
	router.get("/:id", controllers.get);
	router.post("/", productJsonParser, productWriteLimiter, controllers.create);
	router.patch(
		"/:id",
		productJsonParser,
		productWriteLimiter,
		controllers.update,
	);
	router.delete("/:id", productWriteLimiter, controllers.remove);
	router.post("/:id/copy", productWriteLimiter, controllers.copy);

	return router;
}
