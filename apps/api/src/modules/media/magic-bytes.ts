import type { SupportedImageContentType } from "../../lib/storage/image-storage";

export interface DetectedImageType {
	mimeType: SupportedImageContentType;
	ext: "jpg" | "png" | "webp";
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

export function detectImageContentType(
	buffer: Buffer,
): DetectedImageType | null {
	if (buffer.length >= 3) {
		if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
			return { mimeType: "image/jpeg", ext: "jpg" };
		}
	}

	if (buffer.length >= PNG_SIGNATURE.length) {
		let isPng = true;
		for (let i = 0; i < PNG_SIGNATURE.length; i++) {
			if (buffer[i] !== PNG_SIGNATURE[i]) {
				isPng = false;
				break;
			}
		}
		if (isPng) {
			return { mimeType: "image/png", ext: "png" };
		}
	}

	if (buffer.length >= 12) {
		const riff = buffer.subarray(0, 4).toString("ascii");
		const webp = buffer.subarray(8, 12).toString("ascii");
		if (riff === "RIFF" && webp === "WEBP") {
			return { mimeType: "image/webp", ext: "webp" };
		}
	}

	return null;
}
