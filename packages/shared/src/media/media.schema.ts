import { z } from "zod";

export const MAX_MEDIA_FILE_SIZE_BYTES = 5 * 1024 * 1024;

export const ALLOWED_MEDIA_MIME_TYPES = [
	"image/jpeg",
	"image/png",
	"image/webp",
] as const;

export type AllowedMediaMimeType = (typeof ALLOWED_MEDIA_MIME_TYPES)[number];

export const mediaIdParamSchema = z.object({
	id: z.uuid(),
});

export const mediaAssetDtoSchema = z.object({
	id: z.uuid(),
	url: z.url(),
	thumbnailUrl: z.url(),
	width: z.number().int().nullable(),
	height: z.number().int().nullable(),
});

export type MediaAssetDto = z.infer<typeof mediaAssetDtoSchema>;
