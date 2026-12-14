import type { PrismaClient } from "../../generated/prisma/client";
import { logger } from "../../lib/logger";
import type { ImageStorageRegistry } from "../../lib/storage/storage-registry";

const ORPHAN_AGE_MS = 24 * 60 * 60 * 1000;
const ORPHAN_BATCH_SIZE = 200;

export async function cleanupOrphanMediaAssets(params: {
	db: PrismaClient;
	storageRegistry: ImageStorageRegistry;
	now?: Date;
}): Promise<number> {
	const now = params.now ?? new Date();
	const cutoff = new Date(now.getTime() - ORPHAN_AGE_MS);

	const candidates = await params.db.mediaAsset.findMany({
		where: {
			deletedAt: null,
			createdAt: { lt: cutoff },
			products: { none: { deletedAt: null } },
			variants: { none: { deletedAt: null } },
		},
		orderBy: { createdAt: "asc" },
		take: ORPHAN_BATCH_SIZE,
		select: {
			id: true,
			provider: true,
			storageKey: true,
			providerFileId: true,
		},
	});

	let cleanedCount = 0;

	for (const asset of candidates) {
		const claimed = await params.db.mediaAsset.updateMany({
			where: {
				id: asset.id,
				deletedAt: null,
				products: { none: { deletedAt: null } },
				variants: { none: { deletedAt: null } },
			},
			data: { deletedAt: now },
		});

		if (claimed.count === 0) {
			continue;
		}

		cleanedCount++;

		try {
			const storage = params.storageRegistry.get(asset.provider);
			await storage.delete({
				key: asset.storageKey,
				providerFileId: asset.providerFileId,
			});
		} catch (err) {
			logger.error(
				{
					assetId: asset.id,
					storageKey: asset.storageKey,
					provider: asset.provider,
					err: err instanceof Error ? err.message : "Provider delete error",
				},
				"Failed to delete provider file during orphan media cleanup",
			);
		}
	}

	logger.info({ cleanedCount }, "Completed orphan media cleanup run");
	return cleanedCount;
}

export function createMediaOrphanCleanupHandler(deps: {
	db: PrismaClient;
	storageRegistry: ImageStorageRegistry;
}) {
	return async (jobs: Array<{ id: string }>): Promise<void> => {
		for (const _job of jobs) {
			await cleanupOrphanMediaAssets(deps);
		}
	};
}
