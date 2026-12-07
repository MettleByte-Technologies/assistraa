import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { emailOTP } from "better-auth/plugins/email-otp";
import { env } from "../config/env";
import { logger } from "./logger";
import { prisma } from "./prisma";
import { generateUuidV7 } from "./uuid";

export const auth = betterAuth({
	database: prismaAdapter(prisma, {
		provider: "postgresql",
	}),
	emailAndPassword: {
		enabled: true,
	},
	trustedOrigins: [env.WEB_URL],
	advanced: {
		database: {
			generateId: () => generateUuidV7(),
		},
	},
	plugins: [
		emailOTP({
			otpLength: 6,
			async sendVerificationOTP({ email, otp, type }) {
				// Dev-only logging until an email job exists
				logger.info({ email, type, otp }, "Verification OTP generated");
			},
		}),
	],
});
