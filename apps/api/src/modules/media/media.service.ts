import {
	MAX_MEDIA_FILE_SIZE_BYTES,
	type MediaAssetDto,
} from "@workspace/shared";
import type {
	MediaAsset,
	Prisma,
	PrismaClient,
} from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import { logger } from "../../lib/logger";
import type { ImageStorageRegistry } from "../../lib/storage/storage-registry";
import { generateUuidV7 } from "../../lib/uuid";
import { resolveWorkspaceCatalogAccess } from "../catalog/catalog-lookup";
import { detectImageContentType } from "./magic-bytes";

export function toMediaAssetDto(
	row: Pick<
		MediaAsset,
		"id" | "provider" | "storageKey" | "width" | "height" | "deletedAt"
	> | null,
	registry: ImageStorageRegistry,
): MediaAssetDto | null {
	if (!row || row.deletedAt !== null) {
		return null;
	}

	try {
		const storage = registry.get(row.provider);
		return {
			id: row.id,
			url: storage.urlFor(row.storageKey, { width: 1200, fit: "scale-down" }),
			thumbnailUrl: storage.urlFor(row.storageKey, {
				width: 160,
				fit: "cover",
			}),
			width: row.width,
			height: row.height,
		};
	} catch (err) {
		logger.error(
			{
				assetId: row.id,
				provider: row.provider,
				err: err instanceof Error ? err.message : "Unknown storage provider",
			},
			"Unregistered image storage provider on MediaAsset",
		);
		return null;
	}
}

export async function uploadMedia(
	db: PrismaClient,
	registry: ImageStorageRegistry,
	params: {
		userId: string;
		workspaceId: string;
		buffer: Buffer;
		sizeBytes: number;
	},
): Promise<MediaAssetDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:write",
	);

	if (params.sizeBytes <= 0 || params.buffer.length === 0) {
		throw new AppError(400, "Image file cannot be empty", "VALIDATION_ERROR", {
			field: "file",
		});
	}

	if (
		params.sizeBytes > MAX_MEDIA_FILE_SIZE_BYTES ||
		params.buffer.length > MAX_MEDIA_FILE_SIZE_BYTES
	) {
		throw new AppError(
			400,
			"Image file exceeds the 5 MB limit",
			"VALIDATION_ERROR",
			{ field: "file" },
		);
	}

	const detected = detectImageContentType(params.buffer);
	if (!detected) {
		throw new AppError(
			400,
			"Only JPEG, PNG, and WebP images are allowed",
			"VALIDATION_ERROR",
			{ field: "file" },
		);
	}

	const id = generateUuidV7();
	const storageKey = `/workspaces/${workspace.id}/products/${id}.${detected.ext}`;
	const storage = registry.getActive();

	let uploaded: Awaited<ReturnType<typeof storage.upload>>;
	try {
		uploaded = await storage.upload({
			key: storageKey,
			data: params.buffer,
			contentType: detected.mimeType,
		});
	} catch (err) {
		logger.error(
			{
				workspaceId: workspace.id,
				provider: storage.provider,
				storageKey,
				err: err instanceof Error ? err.message : "Provider upload error",
			},
			"Image upload to storage provider failed",
		);
		throw new AppError(502, "Failed to upload image");
	}

	let created: MediaAsset;
	try {
		created = await db.mediaAsset.create({
			data: {
				id,
				workspaceId: workspace.id,
				provider: storage.provider,
				storageKey,
				providerFileId: uploaded.providerFileId,
				mimeType: detected.mimeType,
				sizeBytes: params.buffer.length,
				width: uploaded.width ?? null,
				height: uploaded.height ?? null,
				createdById: params.userId,
			},
		});
	} catch (dbErr) {
		try {
			await storage.delete({
				key: storageKey,
				providerFileId: uploaded.providerFileId,
			});
		} catch (cleanupErr) {
			logger.error(
				{
					storageKey,
					provider: storage.provider,
					err:
						cleanupErr instanceof Error
							? cleanupErr.message
							: "Cleanup delete failed",
				},
				"Failed to delete uploaded image after database insert failure",
			);
		}
		throw dbErr;
	}

	const dto = toMediaAssetDto(created, registry);
	if (!dto) {
		throw new AppError(500, "Failed to build media asset response");
	}
	return dto;
}

export async function deleteMedia(
	db: PrismaClient,
	registry: ImageStorageRegistry,
	params: {
		userId: string;
		workspaceId: string;
		id: string;
	},
): Promise<{ id: string }> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"catalog:write",
	);

	const asset = await db.mediaAsset.findFirst({
		where: {
			id: params.id,
			workspaceId: workspace.id,
			deletedAt: null,
		},
	});

	if (!asset) {
		throw new AppError(404, "Media asset not found");
	}

	const [attachedProduct, attachedVariant] = await Promise.all([
		db.product.findFirst({
			where: { imageAssetId: asset.id, deletedAt: null },
			select: { id: true },
		}),
		db.variant.findFirst({
			where: { imageAssetId: asset.id, deletedAt: null },
			select: { id: true },
		}),
	]);

	if (attachedProduct || attachedVariant) {
		throw new AppError(
			409,
			"Cannot delete media asset while it is attached to a product or variant",
		);
	}

	await db.mediaAsset.update({
		where: { id: asset.id },
		data: { deletedAt: new Date() },
	});

	try {
		const storage = registry.get(asset.provider);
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
			"Failed to delete provider file for soft-deleted media asset",
		);
	}

	return { id: asset.id };
}

export async function assertMediaAssetsBelongToWorkspace(
	db: PrismaClient | Prisma.TransactionClient,
	workspaceId: string,
	checks: {
		productImageAssetId?: string | null;
		variantImageAssetIds?: Array<string | null | undefined>;
	},
): Promise<void> {
	const ids = new Set<string>();
	if (checks.productImageAssetId) {
		ids.add(checks.productImageAssetId);
	}
	for (const id of checks.variantImageAssetIds ?? []) {
		if (id) ids.add(id);
	}
	if (ids.size === 0) return;

	const found = await db.mediaAsset.findMany({
		where: {
			id: { in: [...ids] },
			workspaceId,
			deletedAt: null,
		},
		select: { id: true },
	});
	const foundSet = new Set(found.map((item) => item.id));

	if (checks.productImageAssetId && !foundSet.has(checks.productImageAssetId)) {
		throw new AppError(
			400,
			"Product image asset does not belong to this workspace",
			"VALIDATION_ERROR",
			{ field: "imageAssetId" },
		);
	}

	for (const id of checks.variantImageAssetIds ?? []) {
		if (id && !foundSet.has(id)) {
			throw new AppError(
				400,
				"Variant image asset does not belong to this workspace",
				"VALIDATION_ERROR",
				{ field: "imageAssetId" },
			);
		}
	}
}
