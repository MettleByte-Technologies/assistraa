import { describe, expect, it } from "vitest";
import {
	contentInputSchema,
	getRichTextVisibleLength,
	PRODUCT_CONTENT_LIMITS,
	productContentStepSchema,
} from "./index";

describe("getRichTextVisibleLength", () => {
	it("counts visible characters, decodes basic entities, and ignores empty tags", () => {
		expect(getRichTextVisibleLength(null)).toBe(0);
		expect(getRichTextVisibleLength("")).toBe(0);
		expect(getRichTextVisibleLength("<p><br></p><p>   </p>")).toBe(0);
		expect(
			getRichTextVisibleLength("<p>Hello &amp; <strong>World</strong></p>"),
		).toBe(13);
		expect(getRichTextVisibleLength("<p>Line 1</p><p>Line 2</p>")).toBe(13);
		expect(getRichTextVisibleLength("<!-- comment --><p>Hi&#39;s</p>")).toBe(4);
	});
});

describe("contentInputSchema & productContentStepSchema", () => {
	it("caps raw HTML at 40,000 chars and allows <= 40,000 raw HTML before sanitizing", () => {
		const withinCap = `<p>${"a".repeat(39_990)}</p>`;
		expect(contentInputSchema.safeParse({ about: withinCap }).success).toBe(
			true,
		);

		const overCap = `<p>${"a".repeat(40_001)}</p>`;
		const res = contentInputSchema.safeParse({ about: overCap });
		expect(res.success).toBe(false);
		if (!res.success) {
			expect(res.error.issues[0]?.path).toEqual(["about"]);
		}
	});

	it("validates visible text limits in productContentStepSchema with nested error paths", () => {
		const tooLongTitle = `<strong>${"a".repeat(PRODUCT_CONTENT_LIMITS.titleVisibleMax + 1)}</strong>`;
		const titleRes = productContentStepSchema.safeParse({
			content: { title: tooLongTitle, keywords: [] },
		});
		expect(titleRes.success).toBe(false);
		if (!titleRes.success) {
			expect(titleRes.error.issues[0]?.path).toEqual(["content", "title"]);
		}

		const tooLongRich = `<p>${"a".repeat(PRODUCT_CONTENT_LIMITS.richVisibleMax + 1)}</p>`;
		const richRes = productContentStepSchema.safeParse({
			content: { aplusContent: tooLongRich, keywords: [] },
		});
		expect(richRes.success).toBe(false);
		if (!richRes.success) {
			expect(richRes.error.issues[0]?.path).toEqual([
				"content",
				"aplusContent",
			]);
		}
	});

	it("validates keyword limits, invalid characters, and case-insensitive deduplication", () => {
		const parsed = contentInputSchema.parse({
			keywords: ["  Wireless Mouse ", "wireless mouse", "Ergonomic"],
		});
		expect(parsed.keywords).toEqual(["Wireless Mouse", "Ergonomic"]);

		const commaRes = productContentStepSchema.safeParse({
			content: { keywords: ["valid", "bad,comma"] },
		});
		expect(commaRes.success).toBe(false);
		if (!commaRes.success) {
			expect(commaRes.error.issues[0]?.path).toEqual([
				"content",
				"keywords",
				1,
			]);
		}

		const newlineRes = productContentStepSchema.safeParse({
			content: { keywords: ["bad\nline"] },
		});
		expect(newlineRes.success).toBe(false);

		const tooLongKw = productContentStepSchema.safeParse({
			content: { keywords: ["a".repeat(81)] },
		});
		expect(tooLongKw.success).toBe(false);

		const over100 = Array.from({ length: 101 }, (_, i) => `kw-${i}`);
		expect(contentInputSchema.safeParse({ keywords: over100 }).success).toBe(
			false,
		);
	});
});
