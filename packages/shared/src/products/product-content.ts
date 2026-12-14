export const PRODUCT_CONTENT_LIMITS = {
	rawHtmlMax: 40_000,
	sanitizedHtmlMax: 20_000,
	titleVisibleMax: 200,
	subtitleVisibleMax: 300,
	richVisibleMax: 5_000,
	keywordsMaxCount: 100,
	keywordMinLength: 1,
	keywordMaxLength: 80,
} as const;

export const PRODUCT_CONTENT_ALLOWED_TAGS = [
	"p",
	"br",
	"strong",
	"em",
	"u",
	"h2",
	"h3",
	"h4",
	"ul",
	"ol",
	"li",
	"blockquote",
	"a",
] as const;

export const PRODUCT_CONTENT_INLINE_TAGS = ["strong", "em", "u", "br"] as const;

export const PRODUCT_CONTENT_ALLOWED_ATTR = ["href", "rel", "target"] as const;

export const PRODUCT_CONTENT_ALLOWED_SCHEMES = [
	"http:",
	"https:",
	"mailto:",
] as const;

const NAMED_ENTITIES: Record<string, string> = {
	"&nbsp;": " ",
	"&amp;": "&",
	"&lt;": "<",
	"&gt;": ">",
	"&quot;": '"',
	"&#39;": "'",
	"&apos;": "'",
};

export function decodeBasicHtmlEntities(text: string): string {
	return text
		.replace(
			/&(?:nbsp|amp|lt|gt|quot|#39|apos);/g,
			(match) => NAMED_ENTITIES[match] ?? match,
		)
		.replace(/&#(\d+);/g, (_, dec: string) => {
			const code = Number.parseInt(dec, 10);
			return Number.isFinite(code) && code > 0 && code <= 0x10ffff
				? String.fromCodePoint(code)
				: "";
		})
		.replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
			const code = Number.parseInt(hex, 16);
			return Number.isFinite(code) && code > 0 && code <= 0x10ffff
				? String.fromCodePoint(code)
				: "";
		});
}

export function getRichTextVisibleLength(
	html: string | null | undefined,
): number {
	if (!html) return 0;
	const withoutComments = html.replace(/<!--[\s\S]*?-->/g, "");
	const withBreaks = withoutComments
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<\/(?:p|h[2-4]|li|blockquote|div)>/gi, "\n");
	const stripped = withBreaks.replace(/<[^>]*>/g, "");
	const decoded = decodeBasicHtmlEntities(stripped)
		.replace(/\r\n?/g, "\n")
		.replace(/\u00a0/g, " ")
		.trim();
	return decoded.length;
}

export function dedupeKeywords(keywords: readonly string[]): string[] {
	const seen = new Set<string>();
	const result: string[] = [];
	for (const kw of keywords) {
		const key = kw.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		result.push(kw);
	}
	return result;
}
