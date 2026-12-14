import { FakeImageStorage } from "./fake-image-storage";
import type { ImageStorage } from "./image-storage";
import { ImageKitStorage } from "./imagekit-storage";

export interface ImageStorageRegistry {
	readonly activeProvider: string;
	getActive(): ImageStorage;
	get(provider: string): ImageStorage;
}

export function createImageStorageRegistryFromProviders(
	activeProvider: string,
	providers: ReadonlyMap<string, ImageStorage>,
): ImageStorageRegistry {
	return {
		activeProvider,
		getActive(): ImageStorage {
			const impl = providers.get(activeProvider);
			if (!impl) {
				throw new Error(
					`Active image storage provider "${activeProvider}" is not registered`,
				);
			}
			return impl;
		},
		get(provider: string): ImageStorage {
			const impl = providers.get(provider);
			if (!impl) {
				throw new Error(
					`Image storage provider "${provider}" is not registered`,
				);
			}
			return impl;
		},
	};
}

export function createImageStorageRegistry(config: {
	NODE_ENV: "development" | "production" | "test";
	IMAGE_STORAGE_PROVIDER: "imagekit";
	IMAGEKIT_PRIVATE_KEY?: string;
	IMAGEKIT_URL_ENDPOINT?: string;
}): ImageStorageRegistry {
	const providers = new Map<string, ImageStorage>();

	if (config.IMAGEKIT_PRIVATE_KEY && config.IMAGEKIT_URL_ENDPOINT) {
		providers.set(
			"imagekit",
			new ImageKitStorage({
				privateKey: config.IMAGEKIT_PRIVATE_KEY,
				urlEndpoint: config.IMAGEKIT_URL_ENDPOINT,
			}),
		);
	} else if (config.NODE_ENV === "test") {
		providers.set("imagekit", new FakeImageStorage("imagekit"));
	}

	return createImageStorageRegistryFromProviders(
		config.IMAGE_STORAGE_PROVIDER,
		providers,
	);
}

export function createFakeImageStorageRegistry(
	fake = new FakeImageStorage("imagekit"),
): { registry: ImageStorageRegistry; fake: FakeImageStorage } {
	const providers = new Map<string, ImageStorage>([[fake.provider, fake]]);
	return {
		registry: createImageStorageRegistryFromProviders(fake.provider, providers),
		fake,
	};
}
