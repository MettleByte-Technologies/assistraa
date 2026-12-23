import { describe, expect, it, vi } from "vitest";
import { createResendClient, type ResendApiError } from "./resend";

describe("createResendClient", () => {
	it("throws when apiKey or defaultFrom is empty", () => {
		expect(() =>
			createResendClient({ apiKey: " ", defaultFrom: "a@b.com" }),
		).toThrow("Resend apiKey is required");
		expect(() =>
			createResendClient({ apiKey: "re_123", defaultFrom: " " }),
		).toThrow("Resend defaultFrom is required");
	});

	it("sends email with expected headers, body, reply_to, and base64 attachment", async () => {
		const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
			new Response(JSON.stringify({ id: "email_123" }), {
				status: 200,
				headers: { "Content-Type": "application/json" },
			}),
		);

		const client = createResendClient({
			apiKey: "re_test_secret",
			defaultFrom: "Assistra <contact@mettlebyte.com>",
			fetchImpl: fetchMock,
		});

		const result = await client.sendEmail({
			to: "supplier@example.com",
			cc: "team@example.com",
			bcc: null,
			replyTo: "buyer@example.com",
			subject: "PO-100",
			html: "<p>Hello</p>",
			text: "Hello",
			idempotencyKey: "po-100-key",
			attachments: [
				{
					filename: "PO-100.pdf",
					content: Buffer.from("pdf-bytes"),
					contentType: "application/pdf",
				},
			],
		});

		expect(result).toEqual({ id: "email_123" });
		expect(fetchMock).toHaveBeenCalledTimes(1);

		const [url, init] = fetchMock.mock.calls[0] ?? [];
		expect(url).toBe("https://api.resend.com/emails");
		expect(init?.method).toBe("POST");
		expect(init?.headers).toEqual({
			Authorization: "Bearer re_test_secret",
			"Content-Type": "application/json",
			"Idempotency-Key": "po-100-key",
		});

		const parsedBody = JSON.parse(init?.body as string);
		expect(parsedBody).toEqual({
			from: "Assistra <contact@mettlebyte.com>",
			to: "supplier@example.com",
			cc: "team@example.com",
			reply_to: "buyer@example.com",
			subject: "PO-100",
			html: "<p>Hello</p>",
			text: "Hello",
			attachments: [
				{
					filename: "PO-100.pdf",
					content: Buffer.from("pdf-bytes").toString("base64"),
					content_type: "application/pdf",
				},
			],
		});
	});

	it("retries on 429 and 503 responses and succeeds on subsequent attempt", async () => {
		const fetchMock = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({ name: "rate_limit_exceeded", message: "Slow down" }),
					{ status: 429, headers: { "retry-after": "0" } },
				),
			)
			.mockResolvedValueOnce(
				new Response(
					JSON.stringify({ name: "internal_error", message: "Unavailable" }),
					{ status: 503 },
				),
			)
			.mockResolvedValueOnce(
				new Response(JSON.stringify({ id: "email_retry_ok" }), { status: 200 }),
			);

		const client = createResendClient({
			apiKey: "re_test_secret",
			defaultFrom: "contact@mettlebyte.com",
			maxRetries: 2,
			fetchImpl: fetchMock,
		});

		const result = await client.sendEmail({
			to: "user@example.com",
			subject: "Retry test",
			text: "Hello",
		});

		expect(result).toEqual({ id: "email_retry_ok" });
		expect(fetchMock).toHaveBeenCalledTimes(3);
	});

	it("does not retry on 4xx client errors and throws ResendApiError", async () => {
		const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
			new Response(
				JSON.stringify({
					name: "validation_error",
					message: "Invalid from address",
				}),
				{ status: 422 },
			),
		);

		const client = createResendClient({
			apiKey: "re_test_secret",
			defaultFrom: "bad-address",
			maxRetries: 2,
			fetchImpl: fetchMock,
		});

		await expect(
			client.sendEmail({
				to: "user@example.com",
				subject: "Bad request",
				text: "Hello",
			}),
		).rejects.toMatchObject({
			name: "ResendApiError",
			statusCode: 422,
			errorName: "validation_error",
			message: "Invalid from address",
		} satisfies Partial<ResendApiError>);

		expect(fetchMock).toHaveBeenCalledTimes(1);
	});
});
