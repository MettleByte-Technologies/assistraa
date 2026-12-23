import {
	forgotPasswordSchema,
	loginSchema,
	resetPasswordSchema,
	signupRequestSchema,
	verifyTwoFactorOtpSchema,
} from "@workspace/shared";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { emailOTP } from "better-auth/plugins/email-otp";
import { twoFactor } from "better-auth/plugins/two-factor";
import { env } from "../config/env";
import type { PrismaClient } from "../generated/prisma/client";
import { hashInviteToken } from "../modules/invitations/invitations.service";
import { loadActor } from "./actor";
import { defaultMailer, type Mailer } from "./email";
import { visibleWorkspacesWhere } from "./policy";
import { prisma } from "./prisma";
import { generateUuidV7 } from "./uuid";

const OTP_COOLDOWN_MS = 60 * 1000;
const OTP_HOURLY_WINDOW_MS = 60 * 60 * 1000;
const OTP_HOURLY_MAX = 5;

const LOGIN_FAIL_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_FAIL_MAX = 5;

const FORGOT_PASSWORD_WINDOW_MS = 60 * 60 * 1000;
const FORGOT_PASSWORD_MAX = 3;

const BLOCKED_2FA_PATHS = new Set([
	"/two-factor/get-totp-uri",
	"/two-factor/verify-totp",
	"/two-factor/generate-backup-codes",
	"/two-factor/verify-backup-code",
	"/two-factor/disable",
]);

export interface OtpRateLimiter {
	consume(email: string): { allowed: boolean; message?: string };
	reset(): void;
}

export interface LoginFailureLimiter {
	isBlocked(email: string, ip: string): boolean;
	recordFailure(email: string, ip: string): void;
	resetKey(email: string, ip: string): void;
	reset(): void;
}

export interface EmailHourlyLimiter {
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

export function createInMemoryLoginFailureLimiter(): LoginFailureLimiter {
	const failures = new Map<string, number[]>();

	const makeKey = (email: string, ip: string) =>
		`${email.trim().toLowerCase()}::${ip}`;

	return {
		isBlocked(email: string, ip: string) {
			const key = makeKey(email, ip);
			const now = Date.now();
			const recent = (failures.get(key) ?? []).filter(
				(ts) => now - ts < LOGIN_FAIL_WINDOW_MS,
			);
			failures.set(key, recent);
			return recent.length >= LOGIN_FAIL_MAX;
		},
		recordFailure(email: string, ip: string) {
			const key = makeKey(email, ip);
			const now = Date.now();
			const recent = (failures.get(key) ?? []).filter(
				(ts) => now - ts < LOGIN_FAIL_WINDOW_MS,
			);
			recent.push(now);
			failures.set(key, recent);
		},
		resetKey(email: string, ip: string) {
			failures.delete(makeKey(email, ip));
		},
		reset() {
			failures.clear();
		},
	};
}

export function createInMemoryForgotPasswordLimiter(): EmailHourlyLimiter {
	const history = new Map<string, number[]>();

	return {
		consume(email: string) {
			const key = email.trim().toLowerCase();
			const now = Date.now();
			const recent = (history.get(key) ?? []).filter(
				(ts) => now - ts < FORGOT_PASSWORD_WINDOW_MS,
			);

			if (recent.length >= FORGOT_PASSWORD_MAX) {
				return {
					allowed: false,
					message:
						"Too many password reset requests for this email. Try again in an hour.",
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

function getRequestIp(headers?: Headers): string {
	const forwarded = headers?.get("x-forwarded-for");
	if (forwarded) {
		const first = forwarded.split(",")[0]?.trim();
		if (first) return first;
	}
	return headers?.get("x-real-ip")?.trim() || "127.0.0.1";
}

function extractCookiePair(
	headers: Headers | undefined,
	cookieName: string,
): string | null {
	if (!headers) return null;
	const setCookies =
		typeof headers.getSetCookie === "function"
			? headers.getSetCookie()
			: [headers.get("set-cookie")].filter((v): v is string => Boolean(v));

	for (const entry of setCookies) {
		const pair = entry.split(";")[0]?.trim();
		if (pair?.startsWith(`${cookieName}=`)) {
			return pair;
		}
	}
	return null;
}

export async function resolveDefaultSessionContext(
	db: PrismaClient,
	userId: string,
): Promise<{
	activeOrganizationId: string | null;
	activeWorkspaceId: string | null;
}> {
	try {
		const actor = await loadActor(db, userId);
		const workspace = await db.workspace.findFirst({
			where: visibleWorkspacesWhere(actor),
			orderBy: { createdAt: "asc" },
			select: { id: true },
		});
		return {
			activeOrganizationId: actor.orgId,
			activeWorkspaceId: workspace?.id ?? null,
		};
	} catch {
		return {
			activeOrganizationId: null,
			activeWorkspaceId: null,
		};
	}
}

export const SESSION_COOKIE_CACHE_MAX_AGE_SECONDS = 90;

const sessionCacheVersions = new Map<string, number>();

export function getSessionCacheVersion(userId: string): string {
	return String(sessionCacheVersions.get(userId) ?? 1);
}

/**
 * Bumps the in-process session cookieCache version for a user so password
 * resets, sign-outs, onboarding, and workspace switches invalidate cached
 * session cookies immediately on this instance.
 */
export function bumpSessionCacheVersion(userId: string): void {
	const next = (sessionCacheVersions.get(userId) ?? 1) + 1;
	sessionCacheVersions.set(userId, next);
}

export interface CreateAuthDeps {
	db: PrismaClient;
	mailer: Mailer;
	otpLimiter: OtpRateLimiter;
	loginLimiter: LoginFailureLimiter;
	forgotPasswordLimiter: EmailHourlyLimiter;
	trustedOrigin: string;
	appUrl: string;
	cookieDomain?: string;
}

export function createAuth(deps: CreateAuthDeps) {
	const normalizedTrustedOrigin = deps.trustedOrigin.replace(/\/+$/, "");
	const normalizedAppUrl = deps.appUrl.replace(/\/+$/, "");
	const trustedOrigins = Array.from(
		new Set([normalizedTrustedOrigin, normalizedAppUrl]),
	);
	const isHttpsDeployment =
		normalizedTrustedOrigin.startsWith("https://") ||
		env.BETTER_AUTH_URL.startsWith("https://");
	const cookieDomain = deps.cookieDomain?.trim() || undefined;
	const sameSiteMode = cookieDomain ? ("lax" as const) : ("none" as const);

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
				twoFactorEnabled: {
					type: "boolean",
					required: false,
					defaultValue: true,
					input: false,
				},
			},
		},
		session: {
			cookieCache: {
				enabled: true,
				maxAge: SESSION_COOKIE_CACHE_MAX_AGE_SECONDS,
				strategy: "compact",
				version: (session) => getSessionCacheVersion(session.userId),
			},
			additionalFields: {
				activeOrganizationId: {
					type: "string",
					required: false,
					input: false,
				},
				activeWorkspaceId: {
					type: "string",
					required: false,
					input: false,
				},
			},
		},
		emailAndPassword: {
			enabled: true,
			minPasswordLength: 8,
			requireEmailVerification: true,
			resetPasswordTokenExpiresIn: 3600,
			revokeSessionsOnPasswordReset: true,
			sendResetPassword: async ({ user, token }) => {
				if (!user.emailVerified) return;
				const base = deps.appUrl.replace(/\/+$/, "");
				const resetUrl = `${base}/reset-password?token=${encodeURIComponent(token)}`;
				void deps.mailer.sendPasswordResetEmail(user.email, resetUrl);
			},
			onPasswordReset: async ({ user }) => {
				bumpSessionCacheVersion(user.id);
				void deps.mailer.sendPasswordChangedEmail(user.email, user.name);
			},
			customSyntheticUser: ({ coreFields, additionalFields, id }) => ({
				...coreFields,
				...additionalFields,
				termsAcceptedAt: null,
				twoFactorEnabled: true,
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
			sendOnSignIn: true,
		},
		trustedOrigins,
		advanced: {
			useSecureCookies: isHttpsDeployment,
			...(cookieDomain
				? {
						crossSubDomainCookies: {
							enabled: true,
							domain: cookieDomain,
						},
					}
				: {}),
			...(isHttpsDeployment
				? {
						defaultCookieAttributes: {
							sameSite: sameSiteMode,
							secure: true,
							httpOnly: true,
						},
					}
				: {}),
			database: {
				generateId: () => generateUuidV7(),
			},
		},
		hooks: {
			before: createAuthMiddleware(async (ctx) => {
				if (BLOCKED_2FA_PATHS.has(ctx.path)) {
					throw new APIError("NOT_FOUND", { message: "Not found" });
				}

				if (ctx.path === "/sign-up/email") {
					const parsed = signupRequestSchema.safeParse(ctx.body);
					if (!parsed.success) {
						throw new APIError("BAD_REQUEST", {
							message:
								parsed.error.issues[0]?.message ?? "Invalid signup input.",
						});
					}
					if (parsed.data.inviteToken) {
						const tokenHash = hashInviteToken(parsed.data.inviteToken);
						const invitation = await deps.db.invitation.findUnique({
							where: { tokenHash },
							select: {
								id: true,
								email: true,
								status: true,
								expiresAt: true,
								acceptedAt: true,
								revokedAt: true,
							},
						});
						if (
							!invitation ||
							invitation.status !== "PENDING" ||
							invitation.expiresAt <= new Date() ||
							invitation.acceptedAt !== null ||
							invitation.revokedAt !== null
						) {
							throw new APIError("BAD_REQUEST", {
								message: "Invalid or expired invitation.",
							});
						}
						return {
							context: {
								body: {
									...(ctx.body as Record<string, unknown>),
									email: invitation.email,
								},
							},
						};
					}
				}

				if (ctx.path === "/sign-in/email") {
					const parsed = loginSchema.safeParse(ctx.body);
					if (!parsed.success) {
						throw new APIError("BAD_REQUEST", {
							message:
								parsed.error.issues[0]?.message ?? "Invalid login input.",
						});
					}
					const ip = getRequestIp(ctx.headers);
					if (deps.loginLimiter.isBlocked(parsed.data.email, ip)) {
						throw new APIError("TOO_MANY_REQUESTS", {
							message:
								"Too many failed login attempts. Try again in 15 minutes.",
						});
					}
				}

				if (ctx.path === "/request-password-reset") {
					const parsed = forgotPasswordSchema.safeParse(ctx.body);
					if (!parsed.success) {
						throw new APIError("BAD_REQUEST", {
							message:
								parsed.error.issues[0]?.message ?? "Invalid email address.",
						});
					}
					const limit = deps.forgotPasswordLimiter.consume(parsed.data.email);
					if (!limit.allowed) {
						throw new APIError("TOO_MANY_REQUESTS", {
							message: limit.message ?? "Too many requests",
						});
					}
				}

				if (ctx.path === "/reset-password") {
					const body = ctx.body as
						| { token?: unknown; newPassword?: unknown }
						| undefined;
					const query = ctx.query as { token?: unknown } | undefined;
					const parsed = resetPasswordSchema.safeParse({
						token: body?.token ?? query?.token,
						newPassword: body?.newPassword,
					});
					if (!parsed.success) {
						throw new APIError("BAD_REQUEST", {
							message:
								parsed.error.issues[0]?.message ??
								"Invalid password reset input.",
						});
					}
				}

				if (ctx.path === "/two-factor/verify-otp") {
					const parsed = verifyTwoFactorOtpSchema.safeParse(ctx.body);
					if (!parsed.success) {
						throw new APIError("BAD_REQUEST", {
							message:
								parsed.error.issues[0]?.message ?? "Invalid OTP code format.",
						});
					}
				}

				if (ctx.path === "/email-otp/send-verification-otp") {
					const body = ctx.body as
						| { email?: string; type?: string }
						| undefined;
					if (body?.type === "sign-in") {
						throw new APIError("BAD_REQUEST", {
							message: "Use the login flow to request a login code.",
						});
					}
					if (body?.email) {
						const limit = deps.otpLimiter.consume(body.email);
						if (!limit.allowed) {
							throw new APIError("TOO_MANY_REQUESTS", {
								message: limit.message ?? "Too many requests",
							});
						}
					}
				}

				if (ctx.path === "/two-factor/send-otp") {
					const twoFactorCookie = ctx.context.createAuthCookie("two_factor");
					const twoFactorKey = await ctx.getSignedCookie(
						twoFactorCookie.name,
						ctx.context.secret,
					);
					if (twoFactorKey) {
						const verification =
							await ctx.context.internalAdapter.findVerificationValue(
								twoFactorKey,
							);
						if (verification?.value) {
							const user = await ctx.context.internalAdapter.findUserById(
								verification.value,
							);
							if (user?.email) {
								const limit = deps.otpLimiter.consume(user.email);
								if (!limit.allowed) {
									throw new APIError("TOO_MANY_REQUESTS", {
										message: limit.message ?? "Too many requests",
									});
								}
							}
						}
					}
				}
			}),
			after: createAuthMiddleware(async (ctx) => {
				if (ctx.path === "/sign-up/email") {
					const returned = ctx.context.returned as
						| { user?: { id?: string } }
						| APIError
						| undefined;
					if (returned instanceof APIError) return;
					const body = ctx.body as
						| { email?: string; inviteToken?: string }
						| undefined;
					if (body?.inviteToken && returned?.user?.id) {
						await deps.db.invitation.updateMany({
							where: {
								tokenHash: hashInviteToken(body.inviteToken),
								status: "PENDING",
							},
							data: { invitedUserId: returned.user.id },
						});
					} else if (!body?.inviteToken && body?.email) {
						await deps.db.invitation.updateMany({
							where: {
								email: body.email.trim().toLowerCase(),
								status: "PENDING",
							},
							data: { status: "EXPIRED" },
						});
					}
					return;
				}

				if (ctx.path !== "/sign-in/email") return;
				const body = ctx.body as { email?: string } | undefined;
				const email = body?.email;
				const ip = getRequestIp(ctx.headers);
				const returned = ctx.context.returned as
					| { twoFactorRedirect?: boolean; statusCode?: number }
					| APIError
					| undefined;

				if (returned instanceof APIError) {
					if (email && returned.statusCode === 401) {
						deps.loginLimiter.recordFailure(email, ip);
					}
					return;
				}
				if (email) {
					deps.loginLimiter.resetKey(email, ip);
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
							twoFactorEnabled: true,
						},
					}),
				},
			},
			session: {
				create: {
					before: async (session) => {
						const defaults = await resolveDefaultSessionContext(
							deps.db,
							session.userId,
						);
						return {
							data: {
								...session,
								activeOrganizationId:
									session.activeOrganizationId ?? defaults.activeOrganizationId,
								activeWorkspaceId:
									session.activeWorkspaceId ?? defaults.activeWorkspaceId,
							},
						};
					},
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
						void deps.mailer.sendOtpEmail(email, otp, "email-verification");
					}
				},
			}),
			twoFactor({
				twoFactorCookieMaxAge: 300,
				otpOptions: {
					digits: 6,
					period: 5,
					allowedAttempts: 3,
					storeOTP: "hashed",
					sendOTP: async ({ user, otp }) => {
						void deps.mailer.sendOtpEmail(user.email, otp, "sign-in");
					},
				},
			}),
			{
				id: "auto-send-two-factor-otp",
				hooks: {
					after: [
						{
							matcher(context) {
								return context.path === "/sign-in/email";
							},
							handler: createAuthMiddleware(async (ctx) => {
								const returned = ctx.context.returned as
									| { twoFactorRedirect?: boolean }
									| undefined;
								if (returned?.twoFactorRedirect !== true) return;
								const twoFactorCookie =
									ctx.context.createAuthCookie("two_factor");
								const cookiePair = extractCookiePair(
									ctx.context.responseHeaders,
									twoFactorCookie.name,
								);
								if (cookiePair) {
									try {
										await authInstance.api.sendTwoFactorOTP({
											headers: new Headers({ cookie: cookiePair }),
										});
									} catch {
										// Respect OTP cooldown without breaking twoFactorRedirect
									}
								}
							}),
						},
					],
				},
			},
		],
	});

	return authInstance;
}

export const defaultOtpLimiter = createInMemoryOtpLimiter();
export const defaultLoginLimiter = createInMemoryLoginFailureLimiter();
export const defaultForgotPasswordLimiter =
	createInMemoryForgotPasswordLimiter();

export const auth = createAuth({
	db: prisma,
	mailer: defaultMailer,
	otpLimiter: defaultOtpLimiter,
	loginLimiter: defaultLoginLimiter,
	forgotPasswordLimiter: defaultForgotPasswordLimiter,
	trustedOrigin: env.WEB_URL,
	appUrl: env.APP_URL,
	cookieDomain: env.COOKIE_DOMAIN,
});
