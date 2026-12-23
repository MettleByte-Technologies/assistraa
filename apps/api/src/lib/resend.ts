export interface ResendAttachment {
	filename: string;
	content: Buffer | Uint8Array | string;
	contentType?: string;
}

export interface ResendTag {
	name: string;
	value: string;
}

export interface ResendEmailPayload {
	from?: string;
	to: string | string[];
	cc?: string | string[] | null;
	bcc?: string | string[] | null;
	replyTo?: string | string[] | null;
	subject: string;
	html?: string;
	text?: string;
	attachments?: ResendAttachment[];
	headers?: Record<string, string>;
	tags?: ResendTag[];
	idempotencyKey?: string;
}

export interface ResendSendResult {
	id: string;
}

export interface ResendClientConfig {
	apiKey: string;
	defaultFrom: string;
	baseUrl?: string;
	timeoutMs?: number;
	maxRetries?: number;
	fetchImpl?: typeof fetch;
}

export interface ResendClient {
	sendEmail(payload: ResendEmailPayload): Promise<ResendSendResult>;
}

export class ResendApiError extends Error {
	readonly statusCode: number;
	readonly errorName: string;

	constructor(statusCode: number, errorName: string, message: string) {
		super(message);
		this.name = "ResendApiError";
		this.statusCode = statusCode;
		this.errorName = errorName;
	}
}

const DEFAULT_BASE_URL = "https://api.resend.com";
const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_RETRIES = 2;
const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);

function encodeAttachmentContent(
	content: Buffer | Uint8Array | string,
): string {
	if (typeof content === "string") {
		return Buffer.from(content, "utf8").toString("base64");
	}
	return Buffer.isBuffer(content)
		? content.toString("base64")
		: Buffer.from(content).toString("base64");
}

function normalizeRecipients(
	value: string | string[] | null | undefined,
): string | string[] | undefined {
	if (value === null || value === undefined) return undefined;
	if (Array.isArray(value)) {
		return value.length > 0 ? value : undefined;
	}
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : undefined;
}

function computeRetryDelayMs(
	attempt: number,
	retryAfterHeader: string | null,
): number {
	if (retryAfterHeader) {
		const seconds = Number(retryAfterHeader);
		if (Number.isFinite(seconds) && seconds >= 0) {
			return Math.min(seconds * 1000, 10_000);
		}
	}
	const base = 250 * 2 ** attempt;
	const jitter = Math.floor(Math.random() * 100);
	return Math.min(base + jitter, 5_000);
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableNetworkError(error: unknown): boolean {
	if (error instanceof ResendApiError) return false;
	if (error instanceof DOMException && error.name === "TimeoutError") {
		return true;
	}
	return error instanceof TypeError || error instanceof Error;
}

export function createResendClient(config: ResendClientConfig): ResendClient {
	if (!config.apiKey.trim()) {
		throw new Error("Resend apiKey is required");
	}
	if (!config.defaultFrom.trim()) {
		throw new Error("Resend defaultFrom is required");
	}

	const endpoint = `${(config.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "")}/emails`;
	const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
	const maxRetries = Math.max(0, config.maxRetries ?? DEFAULT_MAX_RETRIES);
	const fetchImpl = config.fetchImpl ?? fetch;
	const authHeader = `Bearer ${config.apiKey}`;

	return {
		async sendEmail(payload: ResendEmailPayload): Promise<ResendSendResult> {
			const cc = normalizeRecipients(payload.cc);
			const bcc = normalizeRecipients(payload.bcc);
			const replyTo = normalizeRecipients(payload.replyTo);

			const body: Record<string, unknown> = {
				from: payload.from?.trim() || config.defaultFrom,
				to: payload.to,
				subject: payload.subject,
			};

			if (cc !== undefined) body.cc = cc;
			if (bcc !== undefined) body.bcc = bcc;
			if (replyTo !== undefined) body.reply_to = replyTo;
			if (payload.html !== undefined) body.html = payload.html;
			if (payload.text !== undefined) body.text = payload.text;
			if (payload.headers !== undefined) body.headers = payload.headers;
			if (payload.tags !== undefined && payload.tags.length > 0) {
				body.tags = payload.tags;
			}
			if (payload.attachments !== undefined && payload.attachments.length > 0) {
				body.attachments = payload.attachments.map((att) => ({
					filename: att.filename,
					content: encodeAttachmentContent(att.content),
					...(att.contentType ? { content_type: att.contentType } : {}),
				}));
			}

			const headers: Record<string, string> = {
				Authorization: authHeader,
				"Content-Type": "application/json",
			};
			if (payload.idempotencyKey) {
				headers["Idempotency-Key"] = payload.idempotencyKey;
			}

			const serializedBody = JSON.stringify(body);

			let lastError: unknown;
			for (let attempt = 0; attempt <= maxRetries; attempt++) {
				try {
					const response = await fetchImpl(endpoint, {
						method: "POST",
						headers,
						body: serializedBody,
						signal: AbortSignal.timeout(timeoutMs),
					});

					if (response.ok) {
						const data = (await response.json()) as { id?: string };
						if (!data.id) {
							throw new ResendApiError(
								response.status,
								"invalid_response",
								"Resend API returned success without an email id",
							);
						}
						return { id: data.id };
					}

					const rawText = await response.text().catch(() => "");
					let errorName = "resend_api_error";
					let errorMessage = `Resend API request failed with status ${response.status}`;
					if (rawText) {
						try {
							const parsed = JSON.parse(rawText) as {
								name?: string;
								message?: string;
							};
							if (parsed.name) errorName = parsed.name;
							if (parsed.message) errorMessage = parsed.message;
						} catch {
							errorMessage = rawText;
						}
					}

					const apiError = new ResendApiError(
						response.status,
						errorName,
						errorMessage,
					);

					if (
						RETRYABLE_STATUS_CODES.has(response.status) &&
						attempt < maxRetries
					) {
						const delayMs = computeRetryDelayMs(
							attempt,
							response.headers.get("retry-after"),
						);
						await sleep(delayMs);
						lastError = apiError;
						continue;
					}

					throw apiError;
				} catch (error) {
					lastError = error;
					if (isRetryableNetworkError(error) && attempt < maxRetries) {
						await sleep(computeRetryDelayMs(attempt, null));
						continue;
					}
					throw error;
				}
			}

			throw lastError;
		},
	};
}
