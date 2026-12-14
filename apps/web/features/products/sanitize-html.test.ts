import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { createBrowserHtmlSanitizer } from "./sanitize-html";

describe("createBrowserHtmlSanitizer", () => {
	const dom = new JSDOM("");
	const sanitize = createBrowserHtmlSanitizer(dom.window as unknown as Window);

	it("blocks all XSS bypass payloads (xmp, noscript, textarea/option, svg:animate, meta refresh, obfuscated links)", () => {
		const payloads = [
			`<script>alert(1)</script><p>Ok</p>`,
			`<xmp><img src=x onerror=alert(1)></xmp><p>Safe</p>`,
			`<noscript><p title="</noscript><img src=x onerror=alert(1)>">Text</noscript>`,
			`<textarea>&lt;img src=x onerror=alert(1)&gt;</textarea><p>Ok</p>`,
			`<option>&lt;script&gt;alert(1)&lt;/script&gt;</option><p>Ok</p>`,
			`</textarea/><img src=x onerror=alert(1)>`,
			`<svg><svg:animate onbegin="alert(1)" attributeName="href" dur="1s" /></svg><p>Ok</p>`,
			`<meta http-equiv="refresh" content="0;url=javascript:alert(1)"><p>Ok</p>`,
			`<a href="  java\tscript:alert(1)">bad</a>`,
			`<a href="dAtA:text/html,<script>alert(1)</script>">bad</a>`,
		];

		for (const payload of payloads) {
			const clean = sanitize(payload, "rich") ?? "";
			const doc = new JSDOM(`<body>${clean}</body>`).window.document;
			expect(
				doc.querySelectorAll(
					"script, img, iframe, svg, form, table, xmp, noscript, textarea, option, meta",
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
				if (el.tagName === "A") {
					expect(el.getAttribute("href")).toBeNull();
				}
			}
		}
	});

	it("preserves safe formatting and forces rel and target on valid links", () => {
		const clean = sanitize(
			'<p><strong>Hello</strong> <a href="https://example.com">Link</a></p>',
			"rich",
		);
		expect(clean).toBe(
			'<p><strong>Hello</strong> <a href="https://example.com" rel="noopener noreferrer" target="_blank">Link</a></p>',
		);
		expect(sanitize("<h2><strong>Title</strong></h2>", "inline")).toBe(
			"<strong>Title</strong>",
		);
	});
});
