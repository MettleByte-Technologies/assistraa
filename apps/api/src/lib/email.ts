import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import nodemailer from "nodemailer";
import { env } from "../config/env";
import { logger } from "./logger";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_CANDIDATES = [
	path.resolve(__dirname, "config/template/email-template.html"),
	path.resolve(__dirname, "../config/template/email-template.html"),
];
const TEMPLATE_PATH =
	TEMPLATE_CANDIDATES.find((candidate) => existsSync(candidate)) ??
	(TEMPLATE_CANDIDATES[1] as string);

export type OtpEmailPurpose = "email-verification" | "sign-in";

export interface MailerConfig {
	host: string;
	port: number;
	user: string;
	pass: string;
	from: string;
	appUrl: string;
	supportEmail: string;
	demoBookingUrl: string;
}

export interface WorkspaceInvitationEmailPayload {
	inviterName: string;
	workspaceName: string;
	role: string;
	actionUrl: string;
}

export interface PurchaseOrderEmailPayload {
	to: string;
	cc?: string | null;
	bcc?: string | null;
	replyTo?: string | null;
	poNumber: string;
	companyName: string;
	supplierName: string;
	totalFormatted: string;
	poDate: string;
	supplierNotes?: string | null;
	pdfBuffer?: Buffer;
}

export interface Mailer {
	sendOtpEmail(
		email: string,
		otp: string,
		purpose?: OtpEmailPurpose,
	): Promise<void>;
	sendWelcomeEmail(email: string, userName: string): Promise<void>;
	sendPasswordResetEmail(email: string, resetUrl: string): Promise<void>;
	sendPasswordChangedEmail(email: string, userName: string): Promise<void>;
	sendWorkspaceInvitationEmail(
		email: string,
		payload: WorkspaceInvitationEmailPayload,
	): Promise<void>;
	sendPurchaseOrderEmail(payload: PurchaseOrderEmailPayload): Promise<void>;
}

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

function renderTemplate(
	baseTemplate: string,
	config: Pick<MailerConfig, "appUrl" | "supportEmail">,
	params: {
		emailTitle: string;
		preheaderText: string;
		headline: string;
		firstName: string;
		bodyHtml: string;
	},
): string {
	const siteUrl = escapeHtml(config.appUrl);
	const supportMailto = `mailto:${escapeHtml(config.supportEmail)}`;

	return baseTemplate
		.replaceAll("{{email_title}}", escapeHtml(params.emailTitle))
		.replaceAll("{{preheader_text}}", escapeHtml(params.preheaderText))
		.replaceAll("{{site_url}}", siteUrl)
		.replaceAll("{{headline}}", escapeHtml(params.headline))
		.replaceAll("{{first_name}}", escapeHtml(params.firstName))
		.replaceAll("{{body_paragraph}}", params.bodyHtml)
		.replaceAll("{{help_url}}", supportMailto)
		.replaceAll("{{company_address}}", "Assistra, Inc.")
		.replaceAll("{{unsubscribe_url}}", siteUrl)
		.replaceAll("{{preferences_url}}", siteUrl)
		.replaceAll("{{privacy_url}}", siteUrl);
}

export function createMailer(
	config: MailerConfig,
	transport = nodemailer.createTransport({
		pool: true,
		host: config.host,
		port: config.port,
		secure: config.port === 465,
		auth: {
			user: config.user,
			pass: config.pass,
		},
	}),
	baseTemplate = readFileSync(TEMPLATE_PATH, "utf8"),
): Mailer {
	return {
		async sendOtpEmail(
			email: string,
			otp: string,
			purpose: OtpEmailPurpose = "email-verification",
		): Promise<void> {
			try {
				const safeOtp = escapeHtml(otp);
				const isLogin = purpose === "sign-in";
				const subject = isLogin
					? "Your Assistra login code"
					: "Your Assistra verification code";
				const headline = isLogin
					? "Your login code"
					: "Verify your email address";
				const leadText = isLogin
					? "Use the login code below to finish signing in to Assistra. It expires in <strong>5 minutes</strong>."
					: "Use the verification code below to confirm your email address. It expires in <strong>5 minutes</strong>.";
				const preheaderText = isLogin
					? `Your Assistra login code is ${otp}. Expires in 5 minutes.`
					: `Your Assistra verification code is ${otp}. Expires in 5 minutes.`;

				const html = renderTemplate(baseTemplate, config, {
					emailTitle: subject,
					preheaderText,
					headline,
					firstName: "there",
					bodyHtml: `${leadText}<br><br>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px 0;">
  <tr>
    <td style="background:#E8F0F2;border:1px solid #D5E3E7;border-radius:10px;padding:16px 28px;font-family:'Outfit','Segoe UI',Helvetica,Arial,sans-serif;font-size:32px;font-weight:600;letter-spacing:8px;color:#2C7381;">
      ${safeOtp}
    </td>
  </tr>
</table>
If you didn&rsquo;t request this code, you can safely ignore this email.`,
				});

				await transport.sendMail({
					from: config.from,
					to: email,
					subject,
					text: isLogin
						? `Your Assistra login code is ${otp}. It expires in 5 minutes.`
						: `Your Assistra verification code is ${otp}. It expires in 5 minutes.`,
					html,
				});
			} catch (error) {
				logger.error(
					{ err: error, email, purpose },
					"Failed to send OTP email",
				);
			}
		},

		async sendWelcomeEmail(email: string, userName: string): Promise<void> {
			try {
				const safeUserName = escapeHtml(userName);
				const safeSupportEmail = escapeHtml(config.supportEmail);
				const safeDemoUrl = escapeHtml(config.demoBookingUrl);

				const html = renderTemplate(baseTemplate, config, {
					emailTitle: "Welcome to Assistra.ai",
					preheaderText:
						"We are so excited to have you on board at Assistra.ai.",
					headline: "Welcome to Assistra.ai",
					firstName: userName,
					bodyHtml: `Hi ${safeUserName},<br><br>
Welcome to Assistra.ai we are so excited to have you on board.<br><br>
<strong>Our Solution</strong><br>
&bull; <strong>Discover Untapped Revenue Opportunities:</strong> Use Opportunity Dashboard<br>
&bull; <strong>Build Better Products with our Assistive CoPilot:</strong> CoPilot<br>
&bull; <strong>AI-Powered Strategy &amp; Decision-Making:</strong> Generate PRD&rsquo;s, Use CoPilot as Product Discovery tool<br>
&bull; <strong>Save Time as we automate:</strong> Automatically create Epics, User Stories, Use Cases, Acceptance Criteria, Test Cases.<br><br>
Our goal is to automate and save you 50% of your time and assist in your product success.<br><br>
As a bootstrapped startup our customers are a top priority so I assure you we will be on top of your feedback and always in listen mode. Our roadmap is not our roadmap, it&rsquo;s what our customers want.<br><br>
<strong>How to provide feedback</strong><br>
Email: Please reach out to <a href="mailto:${safeSupportEmail}">${safeSupportEmail}</a><br><br>
Want to talk with our founder for demo? <a href="${safeDemoUrl}"><strong>Book a demo</strong></a>`,
				});

				await transport.sendMail({
					from: config.from,
					to: email,
					subject: "Welcome to Assistra.ai",
					text: `Hi ${userName}, Welcome to Assistra.ai! Reach out to ${config.supportEmail} for feedback or book a demo at ${config.demoBookingUrl}.`,
					html,
				});
			} catch (error) {
				logger.error({ err: error, email }, "Failed to send welcome email");
			}
		},

		async sendPasswordResetEmail(
			email: string,
			resetUrl: string,
		): Promise<void> {
			try {
				const safeUrl = escapeHtml(resetUrl);
				const html = renderTemplate(baseTemplate, config, {
					emailTitle: "Reset your Assistra password",
					preheaderText:
						"Reset your Assistra password. This link expires in 1 hour.",
					headline: "Reset your password",
					firstName: "there",
					bodyHtml: `We received a request to reset your Assistra password. Click the button below to choose a new password. This link expires in <strong>1 hour</strong> and can only be used once.<br><br>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px 0;">
  <tr>
    <td style="background:#2C7381;border-radius:8px;padding:14px 24px;">
      <a href="${safeUrl}" style="color:#FFFFFF;font-family:'Outfit','Segoe UI',Helvetica,Arial,sans-serif;font-size:16px;font-weight:600;text-decoration:none;display:inline-block;">Reset password</a>
    </td>
  </tr>
</table>
If you didn&rsquo;t request a password reset, you can safely ignore this email.`,
				});

				await transport.sendMail({
					from: config.from,
					to: email,
					subject: "Reset your Assistra password",
					text: `Reset your Assistra password using this link (expires in 1 hour): ${resetUrl}`,
					html,
				});
			} catch (error) {
				logger.error(
					{ err: error, email },
					"Failed to send password reset email",
				);
			}
		},

		async sendPasswordChangedEmail(
			email: string,
			userName: string,
		): Promise<void> {
			try {
				const safeSupportEmail = escapeHtml(config.supportEmail);
				const html = renderTemplate(baseTemplate, config, {
					emailTitle: "Your Assistra password was changed",
					preheaderText: "Your Assistra password was recently changed.",
					headline: "Password changed",
					firstName: userName || "there",
					bodyHtml: `Your Assistra account password was just changed and all active sessions have been signed out.<br><br>
If you made this change, no further action is needed. If you didn&rsquo;t, please contact <a href="mailto:${safeSupportEmail}">${safeSupportEmail}</a> immediately.`,
				});

				await transport.sendMail({
					from: config.from,
					to: email,
					subject: "Your Assistra password was changed",
					text: `Your Assistra password was changed. If this wasn't you, contact ${config.supportEmail}.`,
					html,
				});
			} catch (error) {
				logger.error(
					{ err: error, email },
					"Failed to send password changed email",
				);
			}
		},

		async sendWorkspaceInvitationEmail(
			email: string,
			payload: WorkspaceInvitationEmailPayload,
		): Promise<void> {
			try {
				const safeInviter = escapeHtml(payload.inviterName);
				const safeWorkspace = escapeHtml(payload.workspaceName);
				const safeRole = escapeHtml(payload.role);
				const safeUrl = escapeHtml(payload.actionUrl);
				const subject = `You're invited to ${payload.workspaceName} on Assistra`;
				const html = renderTemplate(baseTemplate, config, {
					emailTitle: subject,
					preheaderText: `${payload.inviterName} invited you to join ${payload.workspaceName} as ${payload.role}.`,
					headline: "Workspace invitation",
					firstName: "there",
					bodyHtml: `<strong>${safeInviter}</strong> invited you to join the <strong>${safeWorkspace}</strong> workspace as <strong>${safeRole}</strong>.<br><br>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px 0;">
  <tr>
    <td style="background:#2C7381;border-radius:8px;padding:12px 24px;">
      <a href="${safeUrl}" style="color:#FFFFFF;text-decoration:none;font-weight:600;font-size:15px;">View invitation</a>
    </td>
  </tr>
</table>
If you do not have an Assistra account yet, sign up with this email address to see and accept the invitation.`,
				});

				await transport.sendMail({
					from: config.from,
					to: email,
					subject,
					text: `${payload.inviterName} invited you to join ${payload.workspaceName} as ${payload.role}. View invitation: ${payload.actionUrl}`,
					html,
				});
			} catch (error) {
				logger.error(
					{ err: error, email },
					"Failed to send workspace invitation email",
				);
			}
		},

		async sendPurchaseOrderEmail(
			payload: PurchaseOrderEmailPayload,
		): Promise<void> {
			const safePo = escapeHtml(payload.poNumber);
			const safeCompany = escapeHtml(payload.companyName);
			const safeSupplier = escapeHtml(payload.supplierName);
			const safeTotal = escapeHtml(payload.totalFormatted);
			const safeDate = escapeHtml(payload.poDate);
			const safeNotes = payload.supplierNotes
				? `<br><br><strong>Notes:</strong><br>${escapeHtml(payload.supplierNotes).replaceAll("\n", "<br>")}`
				: "";

			const subject = `Purchase Order ${payload.poNumber} from ${payload.companyName}`;
			const html = renderTemplate(baseTemplate, config, {
				emailTitle: subject,
				preheaderText: `Purchase Order ${payload.poNumber} (${payload.totalFormatted}) from ${payload.companyName}.`,
				headline: `Purchase Order ${payload.poNumber}`,
				firstName: payload.supplierName,
				bodyHtml: `Please find attached Purchase Order <strong>${safePo}</strong> from <strong>${safeCompany}</strong>.<br><br>
<strong>PO Date:</strong> ${safeDate}<br>
<strong>Total Amount:</strong> ${safeTotal}${safeNotes}`,
			});

			await transport.sendMail({
				from: config.from,
				to: payload.to,
				...(payload.cc ? { cc: payload.cc } : {}),
				...(payload.bcc ? { bcc: payload.bcc } : {}),
				...(payload.replyTo ? { replyTo: payload.replyTo } : {}),
				subject,
				text: `Hello ${safeSupplier}, please find attached Purchase Order ${payload.poNumber} from ${payload.companyName} dated ${payload.poDate} for ${payload.totalFormatted}.`,
				html,
				...(payload.pdfBuffer
					? {
							attachments: [
								{
									filename: `${payload.poNumber}.pdf`,
									content: payload.pdfBuffer,
									contentType: "application/pdf",
								},
							],
						}
					: {}),
			});
		},
	};
}

export const defaultMailer = createMailer({
	host: env.SMTP_HOST,
	port: env.SMTP_PORT,
	user: env.SMTP_USER,
	pass: env.SMTP_PASS,
	from: env.SMTP_FROM,
	appUrl: env.APP_URL,
	supportEmail: env.SUPPORT_EMAIL,
	demoBookingUrl: env.DEMO_BOOKING_URL,
});

export const sendOtpEmail = defaultMailer.sendOtpEmail;
export const sendWelcomeEmail = defaultMailer.sendWelcomeEmail;
export const sendPasswordResetEmail = defaultMailer.sendPasswordResetEmail;
export const sendPasswordChangedEmail = defaultMailer.sendPasswordChangedEmail;
export const sendWorkspaceInvitationEmail =
	defaultMailer.sendWorkspaceInvitationEmail;
