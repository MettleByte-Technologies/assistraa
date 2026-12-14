import { MAX_MEDIA_FILE_SIZE_BYTES } from "@workspace/shared";
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { app } from "../../app";
import type { PrismaClient } from "../../generated/prisma/client";
import { cleanupOrphanMediaAssets } from "../../jobs/handlers/media-orphan-cleanup";
import { logger } from "../../lib/logger";
import { FakeImageStorage } from "../../lib/storage/fake-image-storage";
import { runImageStorageContractTests } from "../../lib/storage/image-storage.contract";
import { createFakeImageStorageRegistry } from "../../lib/storage/storage-registry";
import { errorHandler } from "../../middlewares/error-handler";
import { createMediaRoutes } from "./media.routes";
import { deleteMedia, toMediaAssetDto, uploadMedia } from "./media.service";

const WS1 = "01950000-0000-7000-8000-000000000001";
const WS_OTHER = "01950000-0000-7000-8000-000000000003";

const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_BYTES = Buffer.from([
	0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const WEBP_BYTES = Buffer.from("RIFF\x24\x00\x00\x00WEBPVP8 ", "latin1");
const WAV_RIFF_BYTES = Buffer.from("RIFF\x24\x00\x00\x00WAVEfmt ", "latin1");
const SVG_BYTES = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');

interface MediaAssetRow {
	id: string;
	workspaceId: string;
	provider: string;
	storageKey: string;
	providerFileId: string | null;
	mimeType: string;
	sizeBytes: number;
	width: number | null;
	height: number | null;
	createdById: string;
	createdAt: Date;
	deletedAt: Date | null;
}

function makeInMemoryDb(options?: { failOnMediaCreate?: boolean }) {
	const assets: MediaAssetRow[] = [];
	const products: Array<{
		id: string;
		imageAssetId: string | null;
		deletedAt: Date | null;
	}> = [];
	const variants: Array<{
		id: string;
		imageAssetId: string | null;
		deletedAt: Date | null;
	}> = [];

	const workspaces = [
		{ id: WS1, orgId: "org-1", createdById: "u-1", deletedAt: null },
		{ id: WS_OTHER, orgId: "org-2", createdById: "u-2", deletedAt: null },
	];
	const profiles = [
		{ userId: "u-1", accountType: "ORGANIZATION" as const, orgId: "org-1" },
		{ userId: "u-2", accountType: "ORGANIZATION" as const, orgId: "org-2" },
	];
	const members = [
		{ userId: "u-1", orgId: "org-1", role: "USER" as const },
		{ userId: "u-2", orgId: "org-2", role: "USER" as const },
	];

	function isAttached(assetId: string): boolean {
		return (
			products.some(
				(p) => p.deletedAt === null && p.imageAssetId === assetId,
			) ||
			variants.some((v) => v.deletedAt === null && v.imageAssetId === assetId)
		);
	}

	const db = {
		_assets: assets,
		_products: products,
		_variants: variants,
		user: { findUnique: async () => null },
		profile: {
			findUnique: async ({ where }: { where: { userId: string } }) =>
				profiles.find((p) => p.userId === where.userId) ?? null,
		},
		member: {
			findUnique: async ({
				where,
			}: {
				where: { userId_orgId: { userId: string; orgId: string } };
			}) =>
				members.find(
					(m) =>
						m.userId === where.userId_orgId.userId &&
						m.orgId === where.userId_orgId.orgId,
				) ?? null,
		},
		workspaceMember: { findUnique: async () => null },
		workspace: {
			findFirst: async ({
				where,
			}: {
				where: { AND: Array<{ id?: string; orgId?: string }> };
			}) => {
				const id = where.AND[0]?.id;
				const orgId = where.AND[1]?.orgId;
				return (
					workspaces.find(
						(w) => w.id === id && w.orgId === orgId && w.deletedAt === null,
					) ?? null
				);
			},
		},
		product: {
			findFirst: async ({
				where,
			}: {
				where: { imageAssetId?: string; deletedAt?: null };
			}) =>
				products.find(
					(p) =>
						p.imageAssetId === where.imageAssetId &&
						(where.deletedAt !== null || p.deletedAt === null),
				) ?? null,
		},
		variant: {
			findFirst: async ({
				where,
			}: {
				where: { imageAssetId?: string; deletedAt?: null };
			}) =>
				variants.find(
					(v) =>
						v.imageAssetId === where.imageAssetId &&
						(where.deletedAt !== null || v.deletedAt === null),
				) ?? null,
		},
		mediaAsset: {
			create: async ({
				data,
			}: {
				data: Omit<MediaAssetRow, "createdAt" | "deletedAt">;
			}) => {
				if (options?.failOnMediaCreate) {
					throw new Error("Simulated DB insert failure");
				}
				const row: MediaAssetRow = {
					...data,
					createdAt: new Date(),
					deletedAt: null,
				};
				assets.push(row);
				return { ...row };
			},
			findFirst: async ({
				where,
			}: {
				where: { id: string; workspaceId: string; deletedAt: null };
			}) =>
				assets.find(
					(a) =>
						a.id === where.id &&
						a.workspaceId === where.workspaceId &&
						a.deletedAt === null,
				) ?? null,
			findMany: async ({
				where,
				take,
			}: {
				where: {
					deletedAt?: null;
					createdAt?: { lt: Date };
					products?: { none: { deletedAt: null } };
					variants?: { none: { deletedAt: null } };
				};
				take?: number;
			}) => {
				let list = assets.filter((a) => {
					if (where.deletedAt === null && a.deletedAt !== null) return false;
					if (where.createdAt?.lt && !(a.createdAt < where.createdAt.lt)) {
						return false;
					}
					if ((where.products || where.variants) && isAttached(a.id)) {
						return false;
					}
					return true;
				});
				if (take !== undefined) {
					list = list.slice(0, take);
				}
				return list.map((a) => ({ ...a }));
			},
			update: async ({
				where,
				data,
			}: {
				where: { id: string };
				data: Partial<MediaAssetRow>;
			}) => {
				const idx = assets.findIndex((a) => a.id === where.id);
				if (idx === -1) throw new Error("Not found");
				const updated = { ...(assets[idx] as MediaAssetRow), ...data };
				assets[idx] = updated;
				return { ...updated };
			},
			updateMany: async ({
				where,
				data,
			}: {
				where: {
					id: string;
					deletedAt: null;
					products?: { none: { deletedAt: null } };
					variants?: { none: { deletedAt: null } };
				};
				data: Partial<MediaAssetRow>;
			}) => {
				const idx = assets.findIndex(
					(a) =>
						a.id === where.id &&
						a.deletedAt === null &&
						(!(where.products || where.variants) || !isAttached(a.id)),
				);
				if (idx === -1) return { count: 0 };
				assets[idx] = { ...(assets[idx] as MediaAssetRow), ...data };
				return { count: 1 };
			},
		},
	};

	return db;
}

runImageStorageContractTests("FakeImageStorage", () => new FakeImageStorage());

describe("media HTTP upload & auth middleware", () => {
	it("returns 401 for unauthenticated POST and DELETE requests", async () => {
		const base = `/api/workspaces/${WS1}/media`;
		expect((await request(app).post(base)).status).toBe(401);
		expect((await request(app).delete(`${base}/${WS1}`)).status).toBe(401);
	});

	it("rejects no file, two files, and files over 5 MB + 1 byte via multer", async () => {
		const { registry } = createFakeImageStorageRegistry();
		const testApp = express();
		testApp.use((_req, res, next) => {
			res.locals.authUser = { id: "u-1" };
			next();
		});
		testApp.use(
			"/api/workspaces/:workspaceId/media",
			createMediaRoutes(registry),
		);
		testApp.use(errorHandler);

		const base = `/api/workspaces/${WS1}/media`;

		const noFile = await request(testApp).post(base);
		expect(noFile.status).toBe(400);

		const twoFiles = await request(testApp)
			.post(base)
			.attach("file", PNG_BYTES, "a.png")
			.attach("file", PNG_BYTES, "b.png");
		expect(twoFiles.status).toBe(400);

		const overLimit = Buffer.alloc(MAX_MEDIA_FILE_SIZE_BYTES + 1, 0xff);
		const tooLarge = await request(testApp)
			.post(base)
			.attach("file", overLimit, "huge.jpg");
		expect(tooLarge.status).toBe(400);
	});
});

describe("media service", () => {
	it("uploads valid JPEG, PNG, WebP and builds 1200px / 160px URLs without secrets", async () => {
		const db = makeInMemoryDb();
		const { registry, fake } = createFakeImageStorageRegistry();

		for (const [buf, ext] of [
			[JPEG_BYTES, "jpg"],
			[PNG_BYTES, "png"],
			[WEBP_BYTES, "webp"],
		] as const) {
			const dto = await uploadMedia(db as unknown as PrismaClient, registry, {
				userId: "u-1",
				workspaceId: WS1,
				buffer: buf,
				sizeBytes: buf.length,
			});
			expect(dto.url).toContain("1200");
			expect(dto.thumbnailUrl).toContain("160");
			expect(dto.url).toContain(`/workspaces/${WS1}/products/`);
			expect(dto.url).toContain(`.${ext}`);
			expect(dto.url).not.toMatch(/private_|token=/i);
		}

		expect(db._assets).toHaveLength(3);
		expect(fake.size()).toBe(3);
	});

	it("rejects wrong magic bytes with .png name, SVG, non-WebP RIFF, and inaccessible workspace", async () => {
		const db = makeInMemoryDb();
		const { registry } = createFakeImageStorageRegistry();

		await expect(
			uploadMedia(db as unknown as PrismaClient, registry, {
				userId: "u-1",
				workspaceId: WS1,
				buffer: Buffer.from("not-a-png"),
				sizeBytes: 9,
			}),
		).rejects.toMatchObject({ status: 400 });

		await expect(
			uploadMedia(db as unknown as PrismaClient, registry, {
				userId: "u-1",
				workspaceId: WS1,
				buffer: SVG_BYTES,
				sizeBytes: SVG_BYTES.length,
			}),
		).rejects.toMatchObject({ status: 400 });

		await expect(
			uploadMedia(db as unknown as PrismaClient, registry, {
				userId: "u-1",
				workspaceId: WS1,
				buffer: WAV_RIFF_BYTES,
				sizeBytes: WAV_RIFF_BYTES.length,
			}),
		).rejects.toMatchObject({ status: 400 });

		await expect(
			uploadMedia(db as unknown as PrismaClient, registry, {
				userId: "u-1",
				workspaceId: WS_OTHER,
				buffer: PNG_BYTES,
				sizeBytes: PNG_BYTES.length,
			}),
		).rejects.toMatchObject({ status: 404 });
	});

	it("returns 502 with generic message on provider failure and saves nothing", async () => {
		const db = makeInMemoryDb();
		const { registry, fake } = createFakeImageStorageRegistry();
		fake.failNextUpload = true;

		await expect(
			uploadMedia(db as unknown as PrismaClient, registry, {
				userId: "u-1",
				workspaceId: WS1,
				buffer: PNG_BYTES,
				sizeBytes: PNG_BYTES.length,
			}),
		).rejects.toMatchObject({
			status: 502,
			message: "Failed to upload image",
		});

		expect(db._assets).toHaveLength(0);
		expect(fake.size()).toBe(0);
	});

	it("deletes provider file when DB insert fails and logs storageKey if cleanup also fails", async () => {
		const db = makeInMemoryDb({ failOnMediaCreate: true });
		const { registry, fake } = createFakeImageStorageRegistry();

		await expect(
			uploadMedia(db as unknown as PrismaClient, registry, {
				userId: "u-1",
				workspaceId: WS1,
				buffer: PNG_BYTES,
				sizeBytes: PNG_BYTES.length,
			}),
		).rejects.toThrow("Simulated DB insert failure");

		expect(fake.size()).toBe(0);
		expect(fake.deletedInputs).toHaveLength(1);

		const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => {});
		fake.failNextDelete = true;
		await expect(
			uploadMedia(db as unknown as PrismaClient, registry, {
				userId: "u-1",
				workspaceId: WS1,
				buffer: PNG_BYTES,
				sizeBytes: PNG_BYTES.length,
			}),
		).rejects.toThrow("Simulated DB insert failure");

		expect(errorSpy).toHaveBeenCalledWith(
			expect.objectContaining({
				storageKey: expect.stringContaining(`/workspaces/${WS1}/products/`),
			}),
			expect.any(String),
		);
		errorSpy.mockRestore();
	});

	it("deletes unattached asset, blocks attached (409), and returns 404 for another workspace", async () => {
		const db = makeInMemoryDb();
		const { registry, fake } = createFakeImageStorageRegistry();

		const unattached = await uploadMedia(
			db as unknown as PrismaClient,
			registry,
			{
				userId: "u-1",
				workspaceId: WS1,
				buffer: PNG_BYTES,
				sizeBytes: PNG_BYTES.length,
			},
		);

		const attached = await uploadMedia(
			db as unknown as PrismaClient,
			registry,
			{
				userId: "u-1",
				workspaceId: WS1,
				buffer: JPEG_BYTES,
				sizeBytes: JPEG_BYTES.length,
			},
		);
		db._products.push({
			id: "p-1",
			imageAssetId: attached.id,
			deletedAt: null,
		});

		await expect(
			deleteMedia(db as unknown as PrismaClient, registry, {
				userId: "u-1",
				workspaceId: WS1,
				id: attached.id,
			}),
		).rejects.toMatchObject({ status: 409 });

		await expect(
			deleteMedia(db as unknown as PrismaClient, registry, {
				userId: "u-1",
				workspaceId: WS_OTHER,
				id: unattached.id,
			}),
		).rejects.toMatchObject({ status: 404 });

		await deleteMedia(db as unknown as PrismaClient, registry, {
			userId: "u-1",
			workspaceId: WS1,
			id: unattached.id,
		});
		expect(fake.size()).toBe(1);
	});

	it("returns null and logs when a MediaAsset row references an unregistered provider", () => {
		const { registry } = createFakeImageStorageRegistry();
		expect(() => registry.get("s3-unknown")).toThrow(
			'Image storage provider "s3-unknown" is not registered',
		);

		const errorSpy = vi.spyOn(logger, "error").mockImplementation(() => {});
		const dto = toMediaAssetDto(
			{
				id: "asset-1",
				provider: "s3-unknown",
				storageKey: "/workspaces/ws/products/a.png",
				width: 100,
				height: 100,
				deletedAt: null,
			},
			registry,
		);
		expect(dto).toBeNull();
		expect(errorSpy).toHaveBeenCalled();
		errorSpy.mockRestore();
	});
});

describe("media orphan cleanup job", () => {
	it("deletes only old (>24h) unattached assets, spares attached/recent, and is safe to run concurrently", async () => {
		const db = makeInMemoryDb();
		const { registry, fake } = createFakeImageStorageRegistry();

		const oldUnattached = await uploadMedia(
			db as unknown as PrismaClient,
			registry,
			{
				userId: "u-1",
				workspaceId: WS1,
				buffer: PNG_BYTES,
				sizeBytes: PNG_BYTES.length,
			},
		);
		const oldAttached = await uploadMedia(
			db as unknown as PrismaClient,
			registry,
			{
				userId: "u-1",
				workspaceId: WS1,
				buffer: JPEG_BYTES,
				sizeBytes: JPEG_BYTES.length,
			},
		);
		const recentUnattached = await uploadMedia(
			db as unknown as PrismaClient,
			registry,
			{
				userId: "u-1",
				workspaceId: WS1,
				buffer: WEBP_BYTES,
				sizeBytes: WEBP_BYTES.length,
			},
		);

		const now = new Date("2026-12-14T12:00:00.000Z");
		const oldDate = new Date(now.getTime() - 25 * 60 * 60 * 1000);
		const recentDate = new Date(now.getTime() - 2 * 60 * 60 * 1000);

		for (const row of db._assets) {
			if (row.id === oldUnattached.id || row.id === oldAttached.id) {
				row.createdAt = oldDate;
			} else if (row.id === recentUnattached.id) {
				row.createdAt = recentDate;
			}
		}

		db._variants.push({
			id: "v-1",
			imageAssetId: oldAttached.id,
			deletedAt: null,
		});

		const [countA, countB] = await Promise.all([
			cleanupOrphanMediaAssets({
				db: db as unknown as PrismaClient,
				storageRegistry: registry,
				now,
			}),
			cleanupOrphanMediaAssets({
				db: db as unknown as PrismaClient,
				storageRegistry: registry,
				now,
			}),
		]);

		expect(countA + countB).toBe(1);
		expect(fake.size()).toBe(2);
		expect(
			db._assets.find((a) => a.id === oldUnattached.id)?.deletedAt,
		).not.toBeNull();
		expect(
			db._assets.find((a) => a.id === oldAttached.id)?.deletedAt,
		).toBeNull();
		expect(
			db._assets.find((a) => a.id === recentUnattached.id)?.deletedAt,
		).toBeNull();
	});
});
