import { defineConfig } from "tsup";

export default defineConfig({
	entry: [
		"src/index.ts",
		"src/lib/assets.ts",
		"src/modules/reports/reports.pdf.ts",
	],
	outDir: "dist",
	format: ["esm"],
	target: "node22",
	clean: true,
	sourcemap: true,
	external: ["pdfkit"],
	noExternal: ["@workspace/shared"],
});
