import path from "node:path";
import ImageKit, { toFile } from "@imagekit/nodejs";
import {
	type ImageDeleteInput,
	type ImageFitMode,
	type ImageStorage,
	ImageStorageError,
	type ImageUploadInput,
	type ImageUploadResult,
	type ImageUrlOptions,
} from "./image-storage";

export interface ImageKitStorageConfig {
	privateKey: string;
	urlEndpoint: string;
}

function mapFitToImageKitCrop(
	fit: ImageFitMode | undefined,
): "at_max" | "maintain_ratio" | "force" | undefined {
	if (!fit) return undefined;
	switch (fit) {
		case "scale-down":
			return "at_max";
		case "contain":
			return "maintain_ratio";
		case "cover":
			return "maintain_ratio";
	}
}

function splitKey(key: string): { folder: string; fileName: string } {
	if (!key.startsWith("/") || key.endsWith("/")) {
		throw new ImageStorageError(
			"Storage key must start with '/' and include a filename",
			"imagekit",
		);
	}
	const parsed = path.posix.parse(key);
	if (!parsed.base || !parsed.dir) {
		throw new ImageStorageError("Invalid storage key", "imagekit");
	}
	return { folder: parsed.dir, fileName: parsed.base };
}

export class ImageKitStorage implements ImageStorage {
	public readonly provider = "imagekit";
	private readonly client: ImageKit;
	private readonly urlEndpoint: string;

	constructor(config: ImageKitStorageConfig) {
		this.client = new ImageKit({ privateKey: config.privateKey });
		this.urlEndpoint = config.urlEndpoint.replace(/\/+$/, "");
	}

	async upload(input: ImageUploadInput): Promise<ImageUploadResult> {
		if (input.data.length === 0) {
			throw new ImageStorageError(
				"Image buffer cannot be empty",
				this.provider,
			);
		}
		const { folder, fileName } = splitKey(input.key);

		try {
			const file = await toFile(input.data, fileName, {
				type: input.contentType,
			});
			const uploaded = await this.client.files.upload({
				file,
				fileName,
				folder,
				useUniqueFileName: false,
			});

			return {
				providerFileId: uploaded.fileId ?? null,
				...(typeof uploaded.width === "number"
					? { width: uploaded.width }
					: {}),
				...(typeof uploaded.height === "number"
					? { height: uploaded.height }
					: {}),
			};
		} catch (err) {
			if (err instanceof ImageStorageError) {
				throw err;
			}
			throw new ImageStorageError(
				"Provider upload failed",
				this.provider,
				err instanceof Error ? err.message : "Unknown provider error",
			);
		}
	}

	async delete(input: ImageDeleteInput): Promise<void> {
		if (!input.providerFileId) {
			return;
		}
		try {
			await this.client.files.delete(input.providerFileId);
		} catch (err) {
			const status =
				typeof err === "object" && err !== null && "status" in err
					? err.status
					: undefined;
			if (status === 404) {
				return;
			}
			throw new ImageStorageError(
				"Provider delete failed",
				this.provider,
				err instanceof Error ? err.message : "Unknown provider error",
			);
		}
	}

	urlFor(key: string, options?: ImageUrlOptions): string {
		const normalizedKey = key.startsWith("/") ? key : `/${key}`;
		const transformation: Array<{
			width?: number;
			height?: number;
			crop?: "at_max" | "maintain_ratio" | "force";
		}> = [];

		if (options?.width || options?.height || options?.fit) {
			transformation.push({
				...(options.width ? { width: options.width } : {}),
				...(options.height ? { height: options.height } : {}),
				...(options.fit ? { crop: mapFitToImageKitCrop(options.fit) } : {}),
			});
		}

		return this.client.helper.buildSrc({
			urlEndpoint: this.urlEndpoint,
			src: normalizedKey,
			...(transformation.length > 0 ? { transformation } : {}),
		});
	}
}
