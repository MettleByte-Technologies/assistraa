import { signupRequestSchema } from "@workspace/shared";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { emailOTP } from "better-auth/plugins/email-otp";
import { env } from "../config/env";
import type { PrismaClient } from "../generated/prisma/client";
import { defaultMailer, type Mailer } from "./email";
import { prisma } from "./prisma";
import { generateUuidV7 } from "./uuid";

const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_HOURLY_WINDOW_MS = 60 * 60 * 1000;
const OTP_HOURLY_MAX = 5;

export interface OtpRateLimiter {
	consume(email: string): { allowed: boolean; message?: string };
	reset(): void;
}

export function createInMemoryOtpLimiter(): OtpRateLimiter {
	const history = new Map<string, number[]>();

	return {
		consume(email: string) {
			const key = email.trim().toLowerCase();
			const now = Date.now();
			const recent = (history.get(key) ?? []).filter(
				(ts) => now - ts < OTP_HOURLY_WINDOW_MS,
			);

			const lastSent = recent[recent.length - 1];
			if (lastSent !== undefined && now - lastSent < OTP_COOLDOWN_MS) {
				return {
					allowed: false,
					message: "Please wait 60 seconds before requesting another OTP.",
				};
			}

			if (recent.length >= OTP_HOURLY_MAX) {
				return {
					allowed: false,
					message:
						"Too many OTP requests for this email. Try again in an hour.",
				};
			}

			recent.push(now);
			history.set(key, recent);
			return { allowed: true };
		},
		reset() {
			history.clear();
		},
	};
}

export interface CreateAuthDeps {
	db: PrismaClient;
	mailer: Pick<Mailer, "sendOtpEmail">;
	otpLimiter: OtpRateLimiter;
	trustedOrigin: string;
}

export function createAuth(deps: CreateAuthDeps) {
	const authInstance = betterAuth({
		database: prismaAdapter(deps.db, {
			provider: "postgresql",
		}),
		user: {
			additionalFields: {
				termsAcceptedAt: {
					type: "date",
					required: false,
					input: false,
				},
			},
		},
		emailAndPassword: {
			enabled: true,
			minPasswordLength: 8,
			requireEmailVerification: true,
			customSyntheticUser: ({ coreFields, additionalFields, id }) => ({
				...coreFields,
				...additionalFields,
				termsAcceptedAt: null,
				id,
			}),
			onExistingUserSignUp: async ({ user }) => {
				if (!user.emailVerified) {
					try {
						await authInstance.api.sendVerificationOTP({
							body: {
								email: user.email,
								type: "email-verification",
							},
						});
					} catch {
						// Respect cooldown/rate-limit without leaking account state on signup
					}
				}
			},
		},
		emailVerification: {
			autoSignInAfterVerification: true,
		},
		trustedOrigins: [deps.trustedOrigin],
		advanced: {
			database: {
				generateId: () => generateUuidV7(),
			},
		},
		hooks: {
			before: createAuthMiddleware(async (ctx) => {
				if (ctx.path === "/sign-up/email") {
					const parsed = signupRequestSchema.safeParse(ctx.body);
					if (!parsed.success) {
						throw new APIError("BAD_REQUEST", {
							message:
								parsed.error.issues[0]?.message ?? "Invalid signup input.",
						});
					}
				}

				if (ctx.path === "/email-otp/send-verification-otp") {
					const body = ctx.body as { email?: string } | undefined;
					if (body?.email) {
						const limit = deps.otpLimiter.consume(body.email);
						if (!limit.allowed) {
							throw new APIError("TOO_MANY_REQUESTS", {
								message: limit.message ?? "Too many requests",
							});
						}
					}
				}
			}),
		},
		databaseHooks: {
			user: {
				create: {
					before: async (user) => ({
						data: {
							...user,
							termsAcceptedAt: new Date(),
						},
					}),
				},
			},
		},
		plugins: [
			emailOTP({
				otpLength: 6,
				expiresIn: 300,
				allowedAttempts: 3,
				storeOTP: "hashed",
				sendVerificationOnSignUp: true,
				overrideDefaultEmailVerification: true,
				async sendVerificationOTP({ email, otp, type }) {
					if (type === "email-verification") {
						void deps.mailer.sendOtpEmail(email, otp);
					}
				},
			}),
		],
	});

	return authInstance;
}

export const defaultOtpLimiter = createInMemoryOtpLimiter();

export const auth = createAuth({
	db: prisma,
	mailer: defaultMailer,
	otpLimiter: defaultOtpLimiter,
	trustedOrigin: env.WEB_URL,
});
