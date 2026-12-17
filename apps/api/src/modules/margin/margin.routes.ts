import {
	type Router as ExpressRouter,
	type Request,
	type Response,
	Router,
} from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import {
	bulkDeleteMarginController,
	bulkUpdateMarginController,
	copyMarginVariantController,
	exportMarginCsvController,
	listMarginRowsController,
	updateMarginCostsController,
} from "./margin.controller";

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

const marginWriteLimiter = rateLimit({
	windowMs: 60 * 1000,
	limit: 60,
	standardHeaders: true,
	legacyHeaders: false,
	keyGenerator: (req: Request, res: Response) =>
		extractAuthUserId(res.locals) ?? ipKeyGenerator(req.ip ?? "127.0.0.1"),
});

export const marginRoutes: ExpressRouter = Router({ mergeParams: true });

marginRoutes.get("/", listMarginRowsController);
marginRoutes.get("/export", exportMarginCsvController);
marginRoutes.post(
	"/bulk/update",
	marginWriteLimiter,
	bulkUpdateMarginController,
);
marginRoutes.post(
	"/bulk/delete",
	marginWriteLimiter,
	bulkDeleteMarginController,
);
marginRoutes.patch(
	"/:variantId",
	marginWriteLimiter,
	updateMarginCostsController,
);
marginRoutes.post(
	"/:variantId/copy",
	marginWriteLimiter,
	copyMarginVariantController,
);
