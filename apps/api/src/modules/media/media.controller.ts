import { mediaIdParamSchema, workspaceIdParamSchema } from "@workspace/shared";
import type { Request, Response } from "express";
import { AppError } from "../../lib/app-error";
import { prisma } from "../../lib/prisma";
import { sendSuccess } from "../../lib/response";
import type { ImageStorageRegistry } from "../../lib/storage/storage-registry";
import type { AuthLocals } from "../../types/auth-locals";
import { deleteMedia, uploadMedia } from "./media.service";

export function createMediaControllers(registry: ImageStorageRegistry) {
	return {
		async upload(
			req: Request,
			res: Response<unknown, AuthLocals>,
		): Promise<void> {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			if (!req.file) {
				throw new AppError(400, "File is required", "VALIDATION_ERROR", {
					field: "file",
				});
			}

			const asset = await uploadMedia(prisma, registry, {
				userId: res.locals.authUser.id,
				workspaceId,
				buffer: req.file.buffer,
				sizeBytes: req.file.size,
			});
			sendSuccess(res, { asset }, 201);
		},

		async remove(
			req: Request,
			res: Response<unknown, AuthLocals>,
		): Promise<void> {
			const { workspaceId } = workspaceIdParamSchema.parse(req.params);
			const { id } = mediaIdParamSchema.parse(req.params);
			const result = await deleteMedia(prisma, registry, {
				userId: res.locals.authUser.id,
				workspaceId,
				id,
			});
			sendSuccess(res, result);
		},
	};
}
