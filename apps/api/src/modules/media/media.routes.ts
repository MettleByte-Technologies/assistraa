import { MAX_MEDIA_FILE_SIZE_BYTES } from "@workspace/shared";
import {
	type Router as ExpressRouter,
	type NextFunction,
	type Request,
	type Response,
	Router,
} from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import multer, { MulterError } from "multer";
import { AppError } from "../../lib/app-error";
import type { ImageStorageRegistry } from "../../lib/storage/storage-registry";
import { createMediaControllers } from "./media.controller";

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

const mediaUploadLimiter = rateLimit({
	windowMs: 60 * 1000,
	limit: 30,
	standardHeaders: true,
	legacyHeaders: false,
	keyGenerator: (req: Request, res: Response) =>
		extractAuthUserId(res.locals) ?? ipKeyGenerator(req.ip ?? "127.0.0.1"),
});

const uploadMiddleware = multer({
	storage: multer.memoryStorage(),
	limits: {
		fileSize: MAX_MEDIA_FILE_SIZE_BYTES,
		files: 1,
	},
}).single("file");

function handleSingleFileUpload(
	req: Request,
	res: Response,
	next: NextFunction,
): void {
	uploadMiddleware(req, res, (err: unknown) => {
		if (!err) {
			next();
			return;
		}
		if (err instanceof MulterError) {
			if (err.code === "LIMIT_FILE_SIZE") {
				next(
					new AppError(
						400,
						"Image file exceeds the 5 MB limit",
						"VALIDATION_ERROR",
						{ field: "file" },
					),
				);
				return;
			}
			next(
				new AppError(
					400,
					"Exactly one file in field 'file' is required",
					"VALIDATION_ERROR",
					{ field: "file" },
				),
			);
			return;
		}
		next(err);
	});
}

export function createMediaRoutes(
	registry: ImageStorageRegistry,
): ExpressRouter {
	const router = Router({ mergeParams: true });
	const controllers = createMediaControllers(registry);

	router.post(
		"/",
		mediaUploadLimiter,
		handleSingleFileUpload,
		controllers.upload,
	);
	router.delete("/:id", controllers.remove);

	return router;
}
