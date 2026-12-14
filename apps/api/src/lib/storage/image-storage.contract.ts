import { describe, expect, it } from "vitest";
import type { ImageStorage } from "./image-storage";

export function runImageStorageContractTests(
	name: string,
	createStorage: () => ImageStorage,
) {
	describe(`ImageStorage contract (${name})`, () => {
		it("uploads an image, preserves key, and builds thumbnail (160) & large (1200) URLs without secrets", async () => {
			const storage = createStorage();
			const key =
				"/workspaces/ws-1/products/01950000-0000-7000-8000-000000000001.png";
			const png = Buffer.from(
				"89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489",
				"hex",
			);

			const uploaded = await storage.upload({
				key,
				data: png,
				contentType: "image/png",
			});

			expect(uploaded.providerFileId).toBeTruthy();

			const thumbUrl = storage.urlFor(key, { width: 160, fit: "cover" });
			const largeUrl = storage.urlFor(key, { width: 1200, fit: "scale-down" });

			expect(thumbUrl).toContain(key);
			expect(thumbUrl).toContain("160");
			expect(largeUrl).toContain(key);
			expect(largeUrl).toContain("1200");

			for (const url of [thumbUrl, largeUrl]) {
				expect(url).not.toMatch(/private_|ik-signature|token=/i);
			}
		});

		it("deletes an uploaded file and allows deleting twice safely (idempotent)", async () => {
			const storage = createStorage();
			const key =
				"/workspaces/ws-1/products/01950000-0000-7000-8000-000000000002.jpg";
			const uploaded = await storage.upload({
				key,
				data: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
				contentType: "image/jpeg",
			});

			await expect(
				storage.delete({ key, providerFileId: uploaded.providerFileId }),
			).resolves.toBeUndefined();
			await expect(
				storage.delete({ key, providerFileId: uploaded.providerFileId }),
			).resolves.toBeUndefined();
		});

		it("rejects bad upload input (empty buffer or invalid key)", async () => {
			const storage = createStorage();
			await expect(
				storage.upload({
					key: "/workspaces/ws-1/products/empty.png",
					data: Buffer.alloc(0),
					contentType: "image/png",
				}),
			).rejects.toThrow();

			await expect(
				storage.upload({
					key: "relative-key.png",
					data: Buffer.from([0xff, 0xd8, 0xff]),
					contentType: "image/jpeg",
				}),
			).rejects.toThrow();
		});
	});
}
