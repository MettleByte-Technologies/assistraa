import { describe, expect, it, vi } from "vitest";
import { createMailer } from "./email";
import type { ResendClient } from "./resend";

const BASE_TEMPLATE =
	"<html><title>{{email_title}}</title><body><h1>{{headline}}</h1><p>{{first_name}}</p><div>{{body_paragraph}}</div><footer>{{help_url}} {{site_url}}</footer></body></html>";

function createTestMailer(sendEmailImpl?: ResendClient["sendEmail"]) {
	const sendEmail = vi.fn(
		sendEmailImpl ?? (async () => ({ id: "email_test_id" })),
	);
	const mailer = createMailer(
		{
			apiKey: "re_test_key",
			from: "Assistra <contact@mettlebyte.com>",
			appUrl: "http://localhost:3000",
			supportEmail: "support@assistra.ai",
			demoBookingUrl: "http://localhost:3000/demo",
		},
		{ sendEmail },
		BASE_TEMPLATE,
	);
	return { mailer, sendEmail };
}

describe("createMailer (Resend)", () => {
	it("sends OTP verification and sign-in emails", async () => {
		const { mailer, sendEmail } = createTestMailer();

		await mailer.sendOtpEmail(
			"user@example.com",
			"123456",
			"email-verification",
		);
		await mailer.sendOtpEmail("user@example.com", "654321", "sign-in");

		expect(sendEmail).toHaveBeenCalledTimes(2);
		expect(sendEmail.mock.calls[0]?.[0]).toMatchObject({
			from: "Assistra <contact@mettlebyte.com>",
			to: "user@example.com",
			subject: "Your Assistra verification code",
		});
		expect(sendEmail.mock.calls[0]?.[0]?.html).toContain("123456");

		expect(sendEmail.mock.calls[1]?.[0]).toMatchObject({
			to: "user@example.com",
			subject: "Your Assistra login code",
		});
		expect(sendEmail.mock.calls[1]?.[0]?.html).toContain("654321");
	});

	it("sends welcome, password reset, password changed, and invitation emails", async () => {
		const { mailer, sendEmail } = createTestMailer();

		await mailer.sendWelcomeEmail("a@example.com", "Milan");
		await mailer.sendPasswordResetEmail(
			"a@example.com",
			"https://app.test/reset",
		);
		await mailer.sendPasswordChangedEmail("a@example.com", "Milan");
		await mailer.sendWorkspaceInvitationEmail("a@example.com", {
			inviterName: "Alex",
			workspaceName: "Acme",
			role: "ADMIN",
			actionUrl: "https://app.test/invite",
		});

		expect(sendEmail).toHaveBeenCalledTimes(4);
		expect(sendEmail.mock.calls[0]?.[0]?.subject).toBe(
			"Welcome to Assistra.ai",
		);
		expect(sendEmail.mock.calls[1]?.[0]?.html).toContain(
			"https://app.test/reset",
		);
		expect(sendEmail.mock.calls[2]?.[0]?.subject).toBe(
			"Your Assistra password was changed",
		);
		expect(sendEmail.mock.calls[3]?.[0]?.subject).toBe(
			"You're invited to Acme on Assistra",
		);
	});

	it("sends purchase order email with PDF attachment and propagates errors", async () => {
		const { mailer, sendEmail } = createTestMailer();
		const pdfBuffer = Buffer.from("fake-pdf");

		await mailer.sendPurchaseOrderEmail({
			to: "supplier@example.com",
			cc: "team@example.com",
			bcc: "audit@example.com",
			replyTo: "po@example.com",
			poNumber: "PO-2026-01",
			companyName: "Assistra Inc",
			supplierName: "Global Supply",
			totalFormatted: "$1,250.00",
			poDate: "2026-12-23",
			supplierNotes: "Deliver to Dock 2",
			pdfBuffer,
		});

		expect(sendEmail).toHaveBeenCalledWith(
			expect.objectContaining({
				from: "Assistra <contact@mettlebyte.com>",
				to: "supplier@example.com",
				cc: "team@example.com",
				bcc: "audit@example.com",
				replyTo: "po@example.com",
				subject: "Purchase Order PO-2026-01 from Assistra Inc",
				attachments: [
					{
						filename: "PO-2026-01.pdf",
						content: pdfBuffer,
						contentType: "application/pdf",
					},
				],
			}),
		);

		const failing = createTestMailer(async () => {
			throw new Error("Resend down");
		});
		await expect(
			failing.mailer.sendPurchaseOrderEmail({
				to: "supplier@example.com",
				poNumber: "PO-2026-01",
				companyName: "Assistra Inc",
				supplierName: "Global Supply",
				totalFormatted: "$1,250.00",
				poDate: "2026-12-23",
			}),
		).rejects.toThrow("Resend down");
	});

	it("swallows and logs errors for non-PO transactional emails", async () => {
		const { mailer } = createTestMailer(async () => {
			throw new Error("Resend unavailable");
		});

		await expect(
			mailer.sendOtpEmail("user@example.com", "123456"),
		).resolves.toBeUndefined();
		await expect(
			mailer.sendWelcomeEmail("user@example.com", "Milan"),
		).resolves.toBeUndefined();
	});
});
