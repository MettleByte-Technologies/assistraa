import {
	getRichTextVisibleLength,
	PRODUCT_CONTENT_ALLOWED_ATTR,
	PRODUCT_CONTENT_ALLOWED_TAGS,
	PRODUCT_CONTENT_INLINE_TAGS,
	PRODUCT_CONTENT_LIMITS,
} from "@workspace/shared";
import createDOMPurify, { type Config as DOMPurifyConfig } from "dompurify";
import { JSDOM } from "jsdom";
import { ZodError } from "zod";

export interface SanitizedProductContent {
	title: string | null;
	subtitle: string | null;
	about: string | null;
	description: string | null;
	aplusContent: string | null;
	keywords: string[];
}

export interface ProductContentInputShape {
	title?: string | null;
	subtitle?: string | null;
	about?: string | null;
	description?: string | null;
	aplusContent?: string | null;
	keywords?: string[];
}

export interface ProductContentSanitizer {
	sanitizeRich(html: string | null | undefined): string | null;
	sanitizeInline(html: string | null | undefined): string | null;
	sanitizeAndValidate(
		content: ProductContentInputShape,
	): SanitizedProductContent;
}

const ALLOWED_URI_RE = /^(?:https?:|mailto:)/i;
const EMPTY_PARAGRAPH_RE = /<p>(?:\s|&nbsp;|\u00a0|<br\s*\/?>)*<\/p>/gi;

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

function collapseEmptyParagraphs(html: string): string {
	let prev = html;
	while (true) {
		const next = prev.replace(EMPTY_PARAGRAPH_RE, "");
		if (next === prev) return next.trim();
		prev = next;
	}
}

export function createProductContentSanitizer(): ProductContentSanitizer {
	const { window } = new JSDOM("");
	const purify = createDOMPurify(
		window as unknown as Parameters<typeof createDOMPurify>[0],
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

		// Strip link-only attributes if somehow present on non-anchor nodes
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

	function sanitizeRich(html: string | null | undefined): string | null {
		if (!html) return null;
		const sanitized = String(purify.sanitize(html, richConfig));
		const collapsed = collapseEmptyParagraphs(sanitized);
		if (getRichTextVisibleLength(collapsed) === 0) {
			return null;
		}
		return collapsed;
	}

	function sanitizeInline(html: string | null | undefined): string | null {
		if (!html) return null;
		const sanitized = String(purify.sanitize(html, inlineConfig)).trim();
		if (getRichTextVisibleLength(sanitized) === 0) {
			return null;
		}
		return sanitized;
	}

	function sanitizeAndValidate(
		content: ProductContentInputShape,
	): SanitizedProductContent {
		const title = sanitizeInline(content.title);
		const subtitle = sanitizeInline(content.subtitle);
		const about = sanitizeRich(content.about);
		const description = sanitizeRich(content.description);
		const aplusContent = sanitizeRich(content.aplusContent);

		const issues: Array<{
			code: "custom";
			path: (string | number)[];
			message: string;
		}> = [];

		if (
			title !== null &&
			getRichTextVisibleLength(title) > PRODUCT_CONTENT_LIMITS.titleVisibleMax
		) {
			issues.push({
				code: "custom",
				path: ["content", "title"],
				message: `Product title must be at most ${PRODUCT_CONTENT_LIMITS.titleVisibleMax} characters`,
			});
		}

		if (
			subtitle !== null &&
			getRichTextVisibleLength(subtitle) >
				PRODUCT_CONTENT_LIMITS.subtitleVisibleMax
		) {
			issues.push({
				code: "custom",
				path: ["content", "subtitle"],
				message: `Product subtitle must be at most ${PRODUCT_CONTENT_LIMITS.subtitleVisibleMax} characters`,
			});
		}

		const richFields = [
			{ key: "about", label: "About product", value: about },
			{ key: "description", label: "Product description", value: description },
			{
				key: "aplusContent",
				label: "Product A+ content",
				value: aplusContent,
			},
		] as const;

		for (const field of richFields) {
			if (field.value === null) continue;
			if (
				getRichTextVisibleLength(field.value) >
				PRODUCT_CONTENT_LIMITS.richVisibleMax
			) {
				issues.push({
					code: "custom",
					path: ["content", field.key],
					message: `${field.label} must be at most ${PRODUCT_CONTENT_LIMITS.richVisibleMax} characters`,
				});
			} else if (field.value.length > PRODUCT_CONTENT_LIMITS.sanitizedHtmlMax) {
				issues.push({
					code: "custom",
					path: ["content", field.key],
					message: `${field.label} HTML must be at most ${PRODUCT_CONTENT_LIMITS.sanitizedHtmlMax} characters`,
				});
			}
		}

		if (issues.length > 0) {
			throw new ZodError(issues);
		}

		return {
			title,
			subtitle,
			about,
			description,
			aplusContent,
			keywords: content.keywords ?? [],
		};
	}

	return {
		sanitizeRich,
		sanitizeInline,
		sanitizeAndValidate,
	};
}
