import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { generateUuidV7 } from "./lib/uuid";

type Row = Record<string, unknown>;

function createInMemoryPrisma() {
	const tables: Record<string, Row[]> = {
		user: [],
		session: [],
		account: [],
		verification: [],
		twoFactor: [],
		organization: [],
		member: [],
		profile: [],
		workspace: [],
		workspaceMember: [],
		invitation: [],
	};

	function matchesWhere(row: Row, where?: Row): boolean {
		if (!where) return true;
		for (const [key, val] of Object.entries(where)) {
			if (key === "AND" && Array.isArray(val)) {
				if (!val.every((w) => matchesWhere(row, w as Row))) return false;
				continue;
			}
			if (key === "OR" && Array.isArray(val)) {
				if (!val.some((w) => matchesWhere(row, w as Row))) return false;
				continue;
			}
			if (
				val &&
				typeof val === "object" &&
				!Array.isArray(val) &&
				!(val instanceof Date)
			) {
				const cond = val as Record<string, unknown>;
				const actual = row[key];
				if ("not" in cond) {
					if (matchesWhere({ [key]: actual }, { [key]: cond.not }))
						return false;
				}
				if ("equals" in cond && actual !== cond.equals) return false;
				if (
					"lt" in cond &&
					!(
						actual instanceof Date &&
						cond.lt instanceof Date &&
						actual < cond.lt
					)
				)
					return false;
				if (
					"lte" in cond &&
					!(
						actual instanceof Date &&
						cond.lte instanceof Date &&
						actual <= cond.lte
					)
				)
					return false;
				if (
					"gt" in cond &&
					!(
						actual instanceof Date &&
						cond.gt instanceof Date &&
						actual > cond.gt
					)
				)
					return false;
				if (
					"gte" in cond &&
					!(
						actual instanceof Date &&
						cond.gte instanceof Date &&
						actual >= cond.gte
					)
				)
					return false;
				if ("in" in cond && Array.isArray(cond.in) && !cond.in.includes(actual))
					return false;
				continue;
			}
			if (row[key] !== val) return false;
		}
		return true;
	}

	function selectFields(
		row: Row | null,
		select?: Record<string, unknown>,
	): Row | null {
		if (!row) return null;
		if (!select) return { ...row };
		const out: Row = {};
		for (const [k, v] of Object.entries(select)) {
			if (v) out[k] = row[k];
		}
		return out;
	}

	function makeModel(tableName: string) {
		const store = tables[tableName] ?? [];
		return {
			async findUnique(args: { where: Row; select?: Record<string, unknown> }) {
				const found = store.find((r) => matchesWhere(r, args.where)) ?? null;
				return selectFields(found, args.select);
			},
			async findFirst(args?: {
				where?: Row;
				select?: Record<string, unknown>;
			}) {
				const found = store.find((r) => matchesWhere(r, args?.where)) ?? null;
				return selectFields(found, args?.select);
			},
			async findMany(args?: { where?: Row; take?: number; skip?: number }) {
				let list = store.filter((r) => matchesWhere(r, args?.where));
				if (args?.skip) list = list.slice(args.skip);
				if (args?.take) list = list.slice(0, args.take);
				return list.map((r) => ({ ...r }));
			},
			async create(args: { data: Row }) {
				const now = new Date();
				const row: Row = {
					...args.data,
					id: (args.data.id as string | undefined) ?? generateUuidV7(),
					createdAt: (args.data.createdAt as Date | undefined) ?? now,
					updatedAt: (args.data.updatedAt as Date | undefined) ?? now,
				};
				store.push(row);
				return { ...row };
			},
			async update(args: { where: Row; data: Row }) {
				const idx = store.findIndex((r) => matchesWhere(r, args.where));
				if (idx === -1) {
					throw Object.assign(new Error(`${tableName} record not found`), {
						code: "P2025",
					});
				}
				const updated = {
					...store[idx],
					...args.data,
					updatedAt: new Date(),
				};
				store[idx] = updated;
				return { ...updated };
			},
			async updateMany(args: { where?: Row; data: Row }) {
				let count = 0;
				for (let i = 0; i < store.length; i++) {
					const row = store[i];
					if (row && matchesWhere(row, args.where)) {
						store[i] = { ...row, ...args.data, updatedAt: new Date() };
						count++;
					}
				}
				return { count };
			},
			async delete(args: { where: Row }) {
				const idx = store.findIndex((r) => matchesWhere(r, args.where));
				if (idx === -1) {
					throw Object.assign(new Error(`${tableName} record not found`), {
						code: "P2025",
					});
				}
				const [removed] = store.splice(idx, 1);
				return { ...removed };
			},
			async deleteMany(args?: { where?: Row }) {
				let count = 0;
				for (let i = store.length - 1; i >= 0; i--) {
					if (matchesWhere(store[i] ?? {}, args?.where)) {
						store.splice(i, 1);
						count++;
					}
				}
				return { count };
			},
			async count(args?: { where?: Row }) {
				return store.filter((r) => matchesWhere(r, args?.where)).length;
			},
		};
	}

	const client: Record<string, unknown> = {
		user: makeModel("user"),
		session: makeModel("session"),
		account: makeModel("account"),
		verification: makeModel("verification"),
		twoFactor: makeModel("twoFactor"),
		organization: makeModel("organization"),
		member: makeModel("member"),
		profile: makeModel("profile"),
		workspace: makeModel("workspace"),
		workspaceMember: makeModel("workspaceMember"),
		invitation: makeModel("invitation"),
		_tables: tables,
		_reset() {
			for (const key of Object.keys(tables)) {
				const table = tables[key];
				if (table) table.length = 0;
			}
		},
		async $transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
			return fn(client);
		},
	};

	return client;
}

const mockPrisma = vi.hoisted(() => createInMemoryPrisma());
const sentOtps: Array<{ email: string; otp: string; purpose?: string }> = [];
const sentResets: Array<{ email: string; resetUrl: string }> = [];
const sentPasswordChanged: Array<{ email: string; userName: string }> = [];

vi.mock("./lib/prisma", () => ({
	prisma: mockPrisma,
}));

vi.mock("./lib/email", async (importOriginal) => {
	const actual = await importOriginal<typeof import("./lib/email")>();
	const mailerMock = {
		sendOtpEmail: vi.fn(
			async (email: string, otp: string, purpose?: string) => {
				sentOtps.push({ email, otp, purpose });
			},
		),
		sendWelcomeEmail: vi.fn(async () => {}),
		sendPasswordResetEmail: vi.fn(async (email: string, resetUrl: string) => {
			sentResets.push({ email, resetUrl });
		}),
		sendPasswordChangedEmail: vi.fn(async (email: string, userName: string) => {
			sentPasswordChanged.push({ email, userName });
		}),
	};
	return {
		...actual,
		defaultMailer: mailerMock,
		...mailerMock,
	};
});

import { app } from "./app";
import {
	defaultForgotPasswordLimiter,
	defaultLoginLimiter,
	defaultOtpLimiter,
} from "./lib/auth";

function toCookieArray(header: string | string[] | undefined): string[] {
	if (!header) return [];
	return Array.isArray(header) ? header : [header];
}

async function createVerifiedUser(email: string, password = "Password123!") {
	await request(app).post("/api/auth/sign-up/email").send({
		email,
		password,
		name: "Test User",
		termsAccepted: true,
	});
	const otp = sentOtps[sentOtps.length - 1]?.otp ?? "";
	const verifyRes = await request(app)
		.post("/api/auth/email-otp/verify-email")
		.send({ email, otp });
	return { cookies: verifyRes.headers["set-cookie"] };
}

describe("Login with 2FA OTP, Forgot & Reset Password", () => {
	beforeEach(() => {
		(mockPrisma._reset as () => void)();
		sentOtps.length = 0;
		sentResets.length = 0;
		sentPasswordChanged.length = 0;
		defaultOtpLimiter.reset();
		defaultLoginLimiter.reset();
		defaultForgotPasswordLimiter.reset();
	});

	it("returns generic error and sends no OTP for wrong password or unknown email", async () => {
		await createVerifiedUser("loginuser@example.com");
		sentOtps.length = 0;
		defaultOtpLimiter.reset();

		const wrongPass = await request(app)
			.post("/api/auth/sign-in/email")
			.send({ email: "loginuser@example.com", password: "WrongPassword1!" });
		expect(wrongPass.status).toBe(401);
		expect(wrongPass.body.message).toBe("Invalid email or password");
		expect(sentOtps).toHaveLength(0);

		const unknown = await request(app)
			.post("/api/auth/sign-in/email")
			.send({ email: "nobody@example.com", password: "Password123!" });
		expect(unknown.status).toBe(401);
		expect(unknown.body.message).toBe("Invalid email or password");
		expect(sentOtps).toHaveLength(0);
	});

	it("sends login OTP only after valid password, creates no session until OTP verified, and exposes onboardingCompleted", async () => {
		await createVerifiedUser("flow@example.com");
		sentOtps.length = 0;
		defaultOtpLimiter.reset();

		const loginRes = await request(app)
			.post("/api/auth/sign-in/email")
			.send({ email: "flow@example.com", password: "Password123!" });

		expect(loginRes.status).toBe(200);
		expect(loginRes.body).toMatchObject({ twoFactorRedirect: true });
		expect(sentOtps).toHaveLength(1);
		expect(sentOtps[0]?.purpose).toBe("sign-in");

		const twoFactorCookies = toCookieArray(loginRes.headers["set-cookie"]);
		expect(twoFactorCookies.length).toBeGreaterThan(0);

		// No authenticated session exists yet
		const tables = mockPrisma._tables as Record<string, Row[]>;
		expect(tables.session).toHaveLength(1); // Only from initial signup auto-sign-in; login created 0 active session until verify
		const preVerifyMe = await request(app)
			.get("/api/users/me")
			.set("Cookie", twoFactorCookies);
		expect(preVerifyMe.status).toBe(401);

		const verifyOtpRes = await request(app)
			.post("/api/auth/two-factor/verify-otp")
			.set("Cookie", twoFactorCookies)
			.send({ code: sentOtps[0]?.otp });
		expect(verifyOtpRes.status).toBe(200);

		const sessionCookies = toCookieArray(verifyOtpRes.headers["set-cookie"]);
		expect(sessionCookies.length).toBeGreaterThan(0);

		const meRes = await request(app)
			.get("/api/users/me")
			.set("Cookie", sessionCookies);
		expect(meRes.status).toBe(200);
		expect(meRes.body.success).toBe(true);
		expect(meRes.body.data.user.onboardingCompleted).toBe(false);
	});

	it("rejects wrong OTP, expired OTP, and invalidates after 3 failed login OTP attempts", async () => {
		await createVerifiedUser("otpchecks@example.com");
		sentOtps.length = 0;
		defaultOtpLimiter.reset();

		const loginRes = await request(app)
			.post("/api/auth/sign-in/email")
			.send({ email: "otpchecks@example.com", password: "Password123!" });
		const cookies = toCookieArray(loginRes.headers["set-cookie"]);
		const realOtp = sentOtps[0]?.otp ?? "";

		// 3 wrong attempts
		for (let i = 0; i < 3; i++) {
			const bad = await request(app)
				.post("/api/auth/two-factor/verify-otp")
				.set("Cookie", cookies)
				.send({ code: "000000" });
			expect(bad.status).toBe(401);
		}

		// 4th attempt even with real OTP fails
		const fourth = await request(app)
			.post("/api/auth/two-factor/verify-otp")
			.set("Cookie", cookies)
			.send({ code: realOtp });
		expect(fourth.status).toBe(400);

		// Expired OTP check
		defaultOtpLimiter.reset();
		const resend = await request(app)
			.post("/api/auth/two-factor/send-otp")
			.set("Cookie", cookies)
			.send({});
		expect(resend.status).toBe(200);
		const freshOtp = sentOtps[sentOtps.length - 1]?.otp ?? "";

		const tables = mockPrisma._tables as Record<string, Row[]>;
		for (const v of tables.verification ?? []) {
			if (String(v.identifier).startsWith("2fa-otp-")) {
				v.expiresAt = new Date(Date.now() - 10_000);
			}
		}

		const expiredRes = await request(app)
			.post("/api/auth/two-factor/verify-otp")
			.set("Cookie", cookies)
			.send({ code: freshOtp });
		expect(expiredRes.status).toBe(400);
	});

	it("enforces 60s resend cooldown on login OTP", async () => {
		await createVerifiedUser("resendlogin@example.com");
		sentOtps.length = 0;
		defaultOtpLimiter.reset();

		const loginRes = await request(app)
			.post("/api/auth/sign-in/email")
			.send({ email: "resendlogin@example.com", password: "Password123!" });
		const cookies = toCookieArray(loginRes.headers["set-cookie"]);

		const resend = await request(app)
			.post("/api/auth/two-factor/send-otp")
			.set("Cookie", cookies)
			.send({});
		expect(resend.status).toBe(429);
	});

	it("blocks unverified email login and resends signup verification OTP", async () => {
		await request(app).post("/api/auth/sign-up/email").send({
			email: "unverified@example.com",
			password: "Password123!",
			name: "Unverified User",
			termsAccepted: true,
		});
		sentOtps.length = 0;
		defaultOtpLimiter.reset();

		const loginRes = await request(app)
			.post("/api/auth/sign-in/email")
			.send({ email: "unverified@example.com", password: "Password123!" });

		expect(loginRes.status).toBe(403);
		expect(sentOtps).toHaveLength(1);
		expect(sentOtps[0]?.purpose).toBe("email-verification");
	});

	it("throttles after 5 failed password attempts per email+IP (429)", async () => {
		await createVerifiedUser("throttle@example.com");

		for (let i = 0; i < 5; i++) {
			const res = await request(app)
				.post("/api/auth/sign-in/email")
				.send({ email: "throttle@example.com", password: "WrongPassword1!" });
			expect(res.status).toBe(401);
		}

		const sixth = await request(app)
			.post("/api/auth/sign-in/email")
			.send({ email: "throttle@example.com", password: "Password123!" });
		expect(sixth.status).toBe(429);
	});

	it("returns 200 on forgot-password for unknown email and rate-limits after 3 requests/hour", async () => {
		const unknownRes = await request(app)
			.post("/api/auth/request-password-reset")
			.send({ email: "unknown-reset@example.com" });
		expect(unknownRes.status).toBe(200);
		expect(sentResets).toHaveLength(0);

		for (let i = 0; i < 2; i++) {
			const ok = await request(app)
				.post("/api/auth/request-password-reset")
				.send({ email: "unknown-reset@example.com" });
			expect(ok.status).toBe(200);
		}

		const fourth = await request(app)
			.post("/api/auth/request-password-reset")
			.send({ email: "unknown-reset@example.com" });
		expect(fourth.status).toBe(429);
	});

	it("resets password, revokes existing sessions, sends notification email, and rejects used/expired tokens", async () => {
		const { cookies } = await createVerifiedUser("resetuser@example.com");
		expect(cookies).toBeDefined();

		const forgotRes = await request(app)
			.post("/api/auth/request-password-reset")
			.send({ email: "resetuser@example.com" });
		expect(forgotRes.status).toBe(200);
		expect(sentResets).toHaveLength(1);

		const resetUrl = new URL(sentResets[0]?.resetUrl ?? "");
		const token = resetUrl.searchParams.get("token") ?? "";
		expect(token.length).toBeGreaterThan(0);

		const resetRes = await request(app)
			.post("/api/auth/reset-password")
			.send({ token, newPassword: "NewPassword123!" });
		expect(resetRes.status).toBe(200);
		expect(sentPasswordChanged).toEqual([
			{ email: "resetuser@example.com", userName: "Test User" },
		]);

		// Existing session must be revoked
		const meAfterReset = await request(app)
			.get("/api/users/me")
			.set("Cookie", toCookieArray(cookies));
		expect(meAfterReset.status).toBe(401);

		// Reusing the same token fails with 400
		const reuseRes = await request(app)
			.post("/api/auth/reset-password")
			.send({ token, newPassword: "AnotherPassword123!" });
		expect(reuseRes.status).toBe(400);

		// Expired token fails with 400
		const forgotAgain = await request(app)
			.post("/api/auth/request-password-reset")
			.send({ email: "resetuser@example.com" });
		expect(forgotAgain.status).toBe(200);
		const expiredUrl = new URL(sentResets[1]?.resetUrl ?? "");
		const expiredToken = expiredUrl.searchParams.get("token") ?? "";

		const tables = mockPrisma._tables as Record<string, Row[]>;
		for (const v of tables.verification ?? []) {
			if (String(v.identifier).startsWith("reset-password:")) {
				v.expiresAt = new Date(Date.now() - 10_000);
			}
		}

		const expiredResetRes = await request(app)
			.post("/api/auth/reset-password")
			.send({ token: expiredToken, newPassword: "AnotherPassword123!" });
		expect(expiredResetRes.status).toBe(400);
	});

	it("resolves default workspace and org for onboarded users and returns nulls before onboarding", async () => {
		const { resolveDefaultSessionContext } = await import("./lib/auth");
		const tables = mockPrisma._tables as Record<string, Row[]>;

		// Pre-onboarding user (no profile) -> returns nulls without throwing
		const preOnboardCtx = await resolveDefaultSessionContext(
			mockPrisma as never,
			"missing-profile-user",
		);
		expect(preOnboardCtx).toEqual({
			activeOrganizationId: null,
			activeWorkspaceId: null,
		});

		// Onboarded organization user -> returns orgId and first visible workspace
		const userId = "user-onboarded-1";
		const orgId = "org-1";
		const wsId = "ws-1";
		tables.profile?.push({
			userId,
			accountType: "ORGANIZATION",
			orgId,
		});
		tables.member?.push({
			userId,
			orgId,
			role: "SUPER_ADMIN",
		});
		tables.workspace?.push({
			id: wsId,
			orgId,
			deletedAt: null,
			createdAt: new Date(),
		});

		const onboardedCtx = await resolveDefaultSessionContext(
			mockPrisma as never,
			userId,
		);
		expect(onboardedCtx).toEqual({
			activeOrganizationId: orgId,
			activeWorkspaceId: wsId,
		});
	});

	it("sets SameSite=None; Secure cookies when trustedOrigin uses HTTPS", async () => {
		const { toNodeHandler } = await import("better-auth/node");
		const express = (await import("express")).default;
		const {
			createAuth,
			createInMemoryForgotPasswordLimiter,
			createInMemoryLoginFailureLimiter,
			createInMemoryOtpLimiter,
		} = await import("./lib/auth");

		const httpsAuth = createAuth({
			db: mockPrisma as never,
			mailer: {
				sendOtpEmail: async (email, otp, purpose) => {
					sentOtps.push({ email, otp, purpose });
				},
				sendWelcomeEmail: async () => {},
				sendPasswordResetEmail: async () => {},
				sendPasswordChangedEmail: async () => {},
				sendWorkspaceInvitationEmail: async () => {},
				sendPurchaseOrderEmail: async () => {},
			},
			otpLimiter: createInMemoryOtpLimiter(),
			loginLimiter: createInMemoryLoginFailureLimiter(),
			forgotPasswordLimiter: createInMemoryForgotPasswordLimiter(),
			trustedOrigin: "https://assistra.mettlebyte.com/",
			appUrl: "https://assistra.mettlebyte.com",
		});

		const testApp = express();
		testApp.set("trust proxy", 1);
		testApp.all("/api/auth/*splat", toNodeHandler(httpsAuth));

		await request(testApp).post("/api/auth/sign-up/email").send({
			email: "httpscookie@example.com",
			password: "Password123!",
			name: "HTTPS User",
			termsAccepted: true,
		});
		const otp = sentOtps[sentOtps.length - 1]?.otp ?? "";

		const verifyRes = await request(testApp)
			.post("/api/auth/email-otp/verify-email")
			.set("Origin", "https://assistra.mettlebyte.com")
			.set("X-Forwarded-Proto", "https")
			.send({ email: "httpscookie@example.com", otp });

		expect(verifyRes.status).toBe(200);
		const cookies = toCookieArray(verifyRes.headers["set-cookie"]);
		expect(cookies.length).toBeGreaterThan(0);
		for (const cookie of cookies) {
			expect(cookie.toLowerCase()).toContain("samesite=none");
			expect(cookie.toLowerCase()).toContain("secure");
			expect(cookie.toLowerCase()).toContain("httponly");
		}
	});

	it("sets cross-subdomain Domain and SameSite=Lax cookies when cookieDomain is configured", async () => {
		const { toNodeHandler } = await import("better-auth/node");
		const express = (await import("express")).default;
		const {
			createAuth,
			createInMemoryForgotPasswordLimiter,
			createInMemoryLoginFailureLimiter,
			createInMemoryOtpLimiter,
		} = await import("./lib/auth");

		const subAuth = createAuth({
			db: mockPrisma as never,
			mailer: {
				sendOtpEmail: async (email, otp, purpose) => {
					sentOtps.push({ email, otp, purpose });
				},
				sendWelcomeEmail: async () => {},
				sendPasswordResetEmail: async () => {},
				sendPasswordChangedEmail: async () => {},
				sendWorkspaceInvitationEmail: async () => {},
				sendPurchaseOrderEmail: async () => {},
			},
			otpLimiter: createInMemoryOtpLimiter(),
			loginLimiter: createInMemoryLoginFailureLimiter(),
			forgotPasswordLimiter: createInMemoryForgotPasswordLimiter(),
			trustedOrigin: "https://app.mettlebyte.com",
			appUrl: "https://app.mettlebyte.com",
			cookieDomain: ".mettlebyte.com",
		});

		const testApp = express();
		testApp.set("trust proxy", 3);
		testApp.all("/api/auth/*splat", toNodeHandler(subAuth));

		await request(testApp).post("/api/auth/sign-up/email").send({
			email: "subcookie@example.com",
			password: "Password123!",
			name: "Sub User",
			termsAccepted: true,
		});
		const otp = sentOtps[sentOtps.length - 1]?.otp ?? "";

		const verifyRes = await request(testApp)
			.post("/api/auth/email-otp/verify-email")
			.set("Origin", "https://app.mettlebyte.com")
			.set("X-Forwarded-Proto", "https")
			.send({ email: "subcookie@example.com", otp });

		expect(verifyRes.status).toBe(200);
		const cookies = toCookieArray(verifyRes.headers["set-cookie"]);
		expect(cookies.length).toBeGreaterThan(0);
		for (const cookie of cookies) {
			expect(cookie.toLowerCase()).toContain("domain=.mettlebyte.com");
			expect(cookie.toLowerCase()).toContain("samesite=lax");
			expect(cookie.toLowerCase()).toContain("secure");
			expect(cookie.toLowerCase()).toContain("httponly");
		}
	});
});
