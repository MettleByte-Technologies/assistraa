import { PRODUCT_CONTENT_LIMITS } from "@workspace/shared";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { createProductContentSanitizer } from "./product-content.sanitizer";

describe("createProductContentSanitizer", () => {
	const sanitizer = createProductContentSanitizer();

	it("strips XSS vectors, dangerous tags, and event handlers", () => {
		const payloads = [
			`<p>Hello</p><script>alert(1)</script>`,
			`<p onclick="alert(1)">Click</p><img src=x onerror="alert(1)">`,
			`<p style="color:red" class="x" id="y" data-test="1">Styled</p>`,
			`<iframe src="https://evil.com"></iframe><svg onload="alert(1)"></svg>`,
			`<form action="/steal"><input type="text"></form><table><tr><td>cell</td></tr></table>`,
			`<!-- secret comment --><p>Visible</p><p>Unclosed`,
			`<xmp><img src=x onerror=alert(1)></xmp><p>Safe</p>`,
			`<noscript><p title="</noscript><img src=x onerror=alert(1)>">Text</noscript>`,
			`<textarea>&lt;img src=x onerror=alert(1)&gt;</textarea><p>Ok</p>`,
			`<option>&lt;script&gt;alert(1)&lt;/script&gt;</option><p>Ok</p>`,
			`</textarea/><img src=x onerror=alert(1)>`,
			`<svg><svg:animate onbegin="alert(1)" attributeName="href" dur="1s" /></svg><p>Ok</p>`,
			`<meta http-equiv="refresh" content="0;url=javascript:alert(1)"><p>Ok</p>`,
			`<form><math><mtext></form><form><mglyph><svg><mtext><style></mtext></style><img src=x onerror=alert(1)>`,
		];

		for (const payload of payloads) {
			const clean = sanitizer.sanitizeRich(payload) ?? "";
			const doc = new JSDOM(`<body>${clean}</body>`).window.document;
			expect(
				doc.querySelectorAll(
					"script, img, iframe, svg, form, table, xmp, noscript, textarea, option, meta, math",
				).length,
			).toBe(0);
			for (const el of doc.body.querySelectorAll("*")) {
				for (const attr of el.getAttributeNames()) {
					expect(attr.startsWith("on")).toBe(false);
					expect(attr).not.toBe("style");
					expect(attr).not.toBe("class");
					expect(attr).not.toBe("id");
					expect(attr.startsWith("data-")).toBe(false);
				}
			}
			expect(clean).not.toContain("<!--");
		}
	});

	it("strips javascript: and data: links including mixed case and whitespace obfuscation", () => {
		const badLinks = [
			`<a href="javascript:alert(1)">bad</a>`,
			`<a href="JaVaScRiPt:alert(1)">bad</a>`,
			`<a href="  java\tscript:alert(1)">bad</a>`,
			`<a href="&#106;avascript:alert(1)">bad</a>`,
			`<a href="data:text/html,<script>alert(1)</script>">bad</a>`,
			`<a href="dAtA:text/plain,hello">bad</a>`,
		];

		for (const html of badLinks) {
			const clean = sanitizer.sanitizeRich(html) ?? "";
			expect(clean.toLowerCase()).not.toContain("href=");
			expect(clean.toLowerCase()).not.toContain("javascript:");
			expect(clean.toLowerCase()).not.toContain("data:");
		}
	});

	it("preserves allowed formatting and forces rel and target on safe links", () => {
		const html = `
			<h2>Heading 2</h2>
			<h3>Heading 3</h3>
			<h4>Heading 4</h4>
			<p><strong>Bold</strong> <em>Italic</em> <u>Underline</u><br>Next line</p>
			<ul><li>Item 1</li></ul>
			<ol><li>Step 1</li></ol>
			<blockquote>Quote</blockquote>
			<a href="https://example.com/p" onclick="alert(1)">Site</a>
			<a href="mailto:support@example.com">Email</a>
		`;
		const clean = sanitizer.sanitizeRich(html);
		expect(clean).not.toBeNull();
		expect(clean).toContain("<h2>Heading 2</h2>");
		expect(clean).toContain("<h3>Heading 3</h3>");
		expect(clean).toContain("<h4>Heading 4</h4>");
		expect(clean).toContain("<strong>Bold</strong>");
		expect(clean).toContain("<em>Italic</em>");
		expect(clean).toContain("<u>Underline</u>");
		expect(clean).toContain("<ul><li>Item 1</li></ul>");
		expect(clean).toContain("<ol><li>Step 1</li></ol>");
		expect(clean).toContain("<blockquote>Quote</blockquote>");
		expect(clean).toContain(
			'<a href="https://example.com/p" rel="noopener noreferrer" target="_blank">Site</a>',
		);
		expect(clean).toContain(
			'<a href="mailto:support@example.com" rel="noopener noreferrer" target="_blank">Email</a>',
		);
	});

	it("allows only inline tags for title/subtitle and collapses empty paragraphs to null", () => {
		expect(
			sanitizer.sanitizeInline("<h2><strong>Title</strong></h2><p>Sub</p>"),
		).toBe("<strong>Title</strong>Sub");
		expect(
			sanitizer.sanitizeRich("<p></p><p><br></p><p>&nbsp;</p>"),
		).toBeNull();
		expect(sanitizer.sanitizeRich("<p></p><p>Keep</p><p><br></p>")).toBe(
			"<p>Keep</p>",
		);
		expect(sanitizer.sanitizeInline("<script>alert(1)</script>")).toBeNull();
	});

	it("checks visible-text and sanitized HTML limits after sanitizing", () => {
		// Long raw HTML that shrinks below limits after script stripping succeeds
		const padded = `<p>Valid</p><script>${"x".repeat(10_000)}</script>`;
		const ok = sanitizer.sanitizeAndValidate({ about: padded });
		expect(ok.about).toBe("<p>Valid</p>");

		// Exact title boundary (200 ok, 201 fails)
		expect(
			sanitizer.sanitizeAndValidate({
				title: `<strong>${"a".repeat(PRODUCT_CONTENT_LIMITS.titleVisibleMax)}</strong>`,
			}).title,
		).not.toBeNull();
		expect(() =>
			sanitizer.sanitizeAndValidate({
				title: `<strong>${"a".repeat(PRODUCT_CONTENT_LIMITS.titleVisibleMax + 1)}</strong>`,
			}),
		).toThrow(ZodError);

		// Exact subtitle boundary (300 ok, 301 fails)
		expect(() =>
			sanitizer.sanitizeAndValidate({
				subtitle: "a".repeat(PRODUCT_CONTENT_LIMITS.subtitleVisibleMax + 1),
			}),
		).toThrow(ZodError);

		// Exact rich visible boundary (5001 fails)
		expect(() =>
			sanitizer.sanitizeAndValidate({
				description: `<p>${"a".repeat(PRODUCT_CONTENT_LIMITS.richVisibleMax + 1)}</p>`,
			}),
		).toThrow(ZodError);

		// Sanitized HTML length > 20,000 with visible <= 5,000 fails
		const manyTags = `${"<strong>a</strong>".repeat(1_200)}`; // 1200 visible, 25,200 HTML chars
		expect(() =>
			sanitizer.sanitizeAndValidate({ aplusContent: manyTags }),
		).toThrow(ZodError);
	});
});
