import {
	getRichTextVisibleLength,
	PRODUCT_CONTENT_ALLOWED_ATTR,
	PRODUCT_CONTENT_ALLOWED_TAGS,
	PRODUCT_CONTENT_INLINE_TAGS,
} from "@workspace/shared";
import createDOMPurify, { type Config as DOMPurifyConfig } from "dompurify";

const ALLOWED_URI_RE = /^(?:https?:|mailto:)/i;

function stripControlAndWhitespace(value: string): string {
	let out = "";
	for (let i = 0; i < value.length; i++) {
		const code = value.charCodeAt(i);
		if (code <= 0x20 || code === 0x7f) continue;
		out += value[i];
	}
	return out;
}

function isSafeLinkHref(rawHref: string): string | null {
	const cleaned = stripControlAndWhitespace(rawHref);
	if (!cleaned || !ALLOWED_URI_RE.test(cleaned)) {
		return null;
	}
	try {
		const parsed = new URL(cleaned);
		if (
			parsed.protocol !== "http:" &&
			parsed.protocol !== "https:" &&
			parsed.protocol !== "mailto:"
		) {
			return null;
		}
		return cleaned;
	} catch {
		return null;
	}
}

export function createBrowserHtmlSanitizer(win: Window) {
	const purify = createDOMPurify(
		win as unknown as Parameters<typeof createDOMPurify>[0],
	);

	purify.addHook("afterSanitizeAttributes", (node) => {
		if (node.tagName === "A") {
			const rawHref = node.getAttribute("href");
			const safeHref = rawHref ? isSafeLinkHref(rawHref) : null;
			if (!safeHref) {
				node.removeAttribute("href");
				node.removeAttribute("rel");
				node.removeAttribute("target");
				return;
			}
			node.setAttribute("href", safeHref);
			node.setAttribute("rel", "noopener noreferrer");
			node.setAttribute("target", "_blank");
			return;
		}

		node.removeAttribute("href");
		node.removeAttribute("rel");
		node.removeAttribute("target");
	});

	const richConfig: DOMPurifyConfig = {
		ALLOWED_TAGS: [...PRODUCT_CONTENT_ALLOWED_TAGS],
		ALLOWED_ATTR: [...PRODUCT_CONTENT_ALLOWED_ATTR],
		ALLOW_DATA_ATTR: false,
		ALLOW_ARIA_ATTR: false,
		ALLOW_UNKNOWN_PROTOCOLS: false,
		ALLOWED_URI_REGEXP: ALLOWED_URI_RE,
		RETURN_TRUSTED_TYPE: false,
	};

	const inlineConfig: DOMPurifyConfig = {
		ALLOWED_TAGS: [...PRODUCT_CONTENT_INLINE_TAGS],
		ALLOWED_ATTR: [],
		ALLOW_DATA_ATTR: false,
		ALLOW_ARIA_ATTR: false,
		ALLOW_UNKNOWN_PROTOCOLS: false,
		RETURN_TRUSTED_TYPE: false,
	};

	return function sanitize(
		html: string | null | undefined,
		mode: "rich" | "inline" = "rich",
	): string | null {
		if (!html) return null;
		const clean = String(
			purify.sanitize(html, mode === "inline" ? inlineConfig : richConfig),
		).trim();
		if (getRichTextVisibleLength(clean) === 0) return null;
		return clean;
	};
}

let cachedBrowserSanitizer: ReturnType<
	typeof createBrowserHtmlSanitizer
> | null = null;

export function sanitizeProductHtml(
	html: string | null | undefined,
	mode: "rich" | "inline" = "rich",
): string | null {
	if (!html) return null;
	if (typeof window === "undefined") return null;
	if (!cachedBrowserSanitizer) {
		cachedBrowserSanitizer = createBrowserHtmlSanitizer(window);
	}
	return cachedBrowserSanitizer(html, mode);
}
