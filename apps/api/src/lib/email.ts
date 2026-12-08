import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import nodemailer from "nodemailer";
import { env } from "../config/env";
import { logger } from "./logger";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_PATH = path.resolve(
	__dirname,
	"../config/template/email-template.html",
);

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

export interface Mailer {
	sendOtpEmail(email: string, otp: string): Promise<void>;
	sendWelcomeEmail(email: string, userName: string): Promise<void>;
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
		async sendOtpEmail(email: string, otp: string): Promise<void> {
			try {
				const safeOtp = escapeHtml(otp);
				const html = renderTemplate(baseTemplate, config, {
					emailTitle: "Verify your Assistra email",
					preheaderText: `Your Assistra verification code is ${otp}. Expires in 5 minutes.`,
					headline: "Verify your email address",
					firstName: "there",
					bodyHtml: `Use the verification code below to confirm your email address. It expires in <strong>5 minutes</strong>.<br><br>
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
					subject: "Your Assistra verification code",
					text: `Your Assistra verification code is ${otp}. It expires in 5 minutes.`,
					html,
				});
			} catch (error) {
				logger.error({ err: error, email }, "Failed to send OTP email");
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
