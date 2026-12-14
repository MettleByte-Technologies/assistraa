export type ImageFitMode = "contain" | "cover" | "scale-down";

export type SupportedImageContentType =
	| "image/jpeg"
	| "image/png"
	| "image/webp";

export interface ImageUploadInput {
	key: string;
	data: Buffer;
	contentType: SupportedImageContentType;
}

export interface ImageUploadResult {
	providerFileId: string | null;
	width?: number;
	height?: number;
}

export interface ImageDeleteInput {
	key: string;
	providerFileId: string | null;
}

export interface ImageUrlOptions {
	width?: number;
	height?: number;
	fit?: ImageFitMode;
}

export interface ImageStorage {
	readonly provider: string;
	upload(input: ImageUploadInput): Promise<ImageUploadResult>;
	delete(input: ImageDeleteInput): Promise<void>;
	urlFor(key: string, options?: ImageUrlOptions): string;
}

export class ImageStorageError extends Error {
	constructor(
		message: string,
		public readonly provider: string,
		public readonly causeError?: unknown,
	) {
		super(message);
		this.name = "ImageStorageError";
	}
}
