import {
	type ImageDeleteInput,
	type ImageStorage,
	ImageStorageError,
	type ImageUploadInput,
	type ImageUploadResult,
	type ImageUrlOptions,
} from "./image-storage";

interface StoredFakeObject {
	key: string;
	providerFileId: string;
	data: Buffer;
	contentType: string;
}

export class FakeImageStorage implements ImageStorage {
	public readonly provider: string;
	private seq = 1;
	private readonly objectsByKey = new Map<string, StoredFakeObject>();
	private readonly objectsById = new Map<string, StoredFakeObject>();

	public failNextUpload = false;
	public failNextDelete = false;
	public readonly deletedInputs: ImageDeleteInput[] = [];

	constructor(provider = "imagekit") {
		this.provider = provider;
	}

	async upload(input: ImageUploadInput): Promise<ImageUploadResult> {
		if (!input.key.startsWith("/") || input.key.endsWith("/")) {
			throw new ImageStorageError(
				"Storage key must start with '/' and include a filename",
				this.provider,
			);
		}
		if (input.data.length === 0) {
			throw new ImageStorageError(
				"Image buffer cannot be empty",
				this.provider,
			);
		}
		if (this.failNextUpload) {
			this.failNextUpload = false;
			throw new ImageStorageError(
				"Simulated provider upload failure",
				this.provider,
			);
		}

		const providerFileId = `fake-file-${this.seq++}`;
		const stored: StoredFakeObject = {
			key: input.key,
			providerFileId,
			data: Buffer.from(input.data),
			contentType: input.contentType,
		};
		this.objectsByKey.set(input.key, stored);
		this.objectsById.set(providerFileId, stored);

		return {
			providerFileId,
			width: 800,
			height: 600,
		};
	}

	async delete(input: ImageDeleteInput): Promise<void> {
		this.deletedInputs.push(input);
		if (this.failNextDelete) {
			this.failNextDelete = false;
			throw new ImageStorageError(
				"Simulated provider delete failure",
				this.provider,
			);
		}

		if (input.providerFileId) {
			const existing = this.objectsById.get(input.providerFileId);
			if (existing) {
				this.objectsById.delete(existing.providerFileId);
				this.objectsByKey.delete(existing.key);
			}
		}
		const byKey = this.objectsByKey.get(input.key);
		if (byKey) {
			this.objectsByKey.delete(byKey.key);
			this.objectsById.delete(byKey.providerFileId);
		}
	}

	urlFor(key: string, options?: ImageUrlOptions): string {
		const normalizedKey = key.startsWith("/") ? key : `/${key}`;
		const params = new URLSearchParams();
		if (options?.width) params.set("w", String(options.width));
		if (options?.height) params.set("h", String(options.height));
		if (options?.fit) params.set("fit", options.fit);
		const qs = params.toString();
		return `https://cdn.test.local${normalizedKey}${qs ? `?${qs}` : ""}`;
	}

	hasKey(key: string): boolean {
		return this.objectsByKey.has(key);
	}

	size(): number {
		return this.objectsByKey.size;
	}
}
