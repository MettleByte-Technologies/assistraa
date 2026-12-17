import fs from "node:fs";
import path from "node:path";

const REQUIRED_ASSET_FILES = ["logo.png"] as const;

/**
 * Resolves the API static assets directory for both compiled `dist/` execution
 * and `tsx` / `vitest` execution from `src/`.
 */
export function resolveAssetsDir(): string {
	const candidates = [
		path.resolve(import.meta.dirname, "assets"),
		path.resolve(import.meta.dirname, "../../assets"),
	];

	for (const candidate of candidates) {
		if (fs.existsSync(candidate)) {
			return candidate;
		}
	}

	return candidates[0] as string;
}

/**
 * Returns the absolute path to the Assistra PNG logo used in PDF exports.
 */
export function getLogoAssetPath(): string {
	return path.join(resolveAssetsDir(), "logo.png");
}

/**
 * Verifies all required static assets exist and are readable; throws fast on startup
 * if any file is missing.
 */
export function assertRequiredAssetsExist(): void {
	const assetsDir = resolveAssetsDir();
	for (const fileName of REQUIRED_ASSET_FILES) {
		const fullPath = path.join(assetsDir, fileName);
		try {
			fs.accessSync(fullPath, fs.constants.R_OK);
		} catch {
			throw new Error(
				`Missing required API static asset: ${fullPath}. Ensure apps/api/assets/${fileName} exists and is copied to dist/assets during build.`,
			);
		}
	}
}
