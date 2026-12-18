const HIERARCHICAL_SCHEME_PREFIX = /^[a-z][a-z0-9+.-]*:\/\//i;
const NON_HIERARCHICAL_SCHEME_PREFIX =
	/^(?:javascript|data|mailto|tel|file|blob):/i;

/**
 * Prepends https:// when the value has no scheme, so "acme.com" and
 * "https://acme.com" are both accepted. Values that already carry a scheme
 * (http, https, ftp, javascript, ...) are left untouched so protocol
 * validation can reject them with a clear message. Values whose host does not
 * look like a domain (e.g. "not-a-url") are also left untouched so typos are
 * not silently turned into valid URLs.
 */
export function normalizeHttpUrl(value: string): string {
	const trimmed = value.trim();
	if (
		!trimmed ||
		HIERARCHICAL_SCHEME_PREFIX.test(trimmed) ||
		NON_HIERARCHICAL_SCHEME_PREFIX.test(trimmed)
	) {
		return trimmed;
	}
	const host = trimmed.split(/[/?#]/, 1)[0] ?? "";
	const looksLikeHost =
		host.includes(".") ||
		host.startsWith("[") ||
		/^localhost(?::\d+)?$/i.test(host);
	if (!looksLikeHost) {
		return trimmed;
	}
	return `https://${trimmed}`;
}
