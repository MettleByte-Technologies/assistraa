import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { generateUuidV7 } from "./lib/uuid";
import { hashInviteToken } from "./modules/invitations/invitations.service";

type Row = Record<string, unknown>;

function createInMemoryPrisma() {
	const tables: Record<string, Row[]> = {
		user: [],
		session: [],
		account: [],
		verification: [],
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
		const store = tables[tableName]!;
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
					if (matchesWhere(store[i]!, args.where)) {
						store[i] = { ...store[i], ...args.data, updatedAt: new Date() };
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
					if (matchesWhere(store[i]!, args?.where)) {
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
		organization: makeModel("organization"),
		member: makeModel("member"),
		profile: makeModel("profile"),
		workspace: makeModel("workspace"),
		workspaceMember: makeModel("workspaceMember"),
		invitation: makeModel("invitation"),
		_tables: tables,
		_reset() {
			for (const key of Object.keys(tables)) {
				tables[key]!.length = 0;
			}
		},
		async $transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
			return fn(client);
		},
	};

	return client;
}

const mockPrisma = vi.hoisted(() => createInMemoryPrisma());
const sentOtps: Array<{ email: string; otp: string }> = [];
const sentWelcomes: Array<{ email: string; userName: string }> = [];

vi.mock("./lib/prisma", () => ({
	prisma: mockPrisma,
}));

vi.mock("./lib/email", async (importOriginal) => {
	const actual = await importOriginal<typeof import("./lib/email")>();
	return {
		...actual,
		defaultMailer: {
			sendOtpEmail: vi.fn(async (email: string, otp: string) => {
				sentOtps.push({ email, otp });
			}),
			sendWelcomeEmail: vi.fn(async (email: string, userName: string) => {
				sentWelcomes.push({ email, userName });
			}),
		},
		sendOtpEmail: vi.fn(async (email: string, otp: string) => {
			sentOtps.push({ email, otp });
		}),
		sendWelcomeEmail: vi.fn(async (email: string, userName: string) => {
			sentWelcomes.push({ email, userName });
		}),
	};
});

import { app } from "./app";
import { auth, defaultOtpLimiter } from "./lib/auth";

async function signupUser(email: string, password = "Password123!") {
	return request(app).post("/api/auth/sign-up/email").send({
		email,
		password,
		name: "Temp User",
		termsAccepted: true,
	});
}

describe("Auth OTP & Onboarding", () => {
	beforeEach(() => {
		(mockPrisma._reset as () => void)();
		sentOtps.length = 0;
		sentWelcomes.length = 0;
		defaultOtpLimiter.reset();
	});

	it("rejects signup when termsAccepted is not true", async () => {
		const res = await request(app).post("/api/auth/sign-up/email").send({
			email: "noterms@example.com",
			password: "Password123!",
			name: "No Terms",
			termsAccepted: false,
		});
		expect(res.status).toBe(400);
	});

	it("rejects a wrong OTP", async () => {
		const signupRes = await signupUser("wrongotp@example.com");
		expect(signupRes.status).toBe(200);
		expect(sentOtps).toHaveLength(1);

		const verifyRes = await request(app)
			.post("/api/auth/email-otp/verify-email")
			.send({ email: "wrongotp@example.com", otp: "000000" });

		expect(verifyRes.status).toBe(400);
	});

	it("rejects an expired OTP", async () => {
		await signupUser("expired@example.com");
		const otp = sentOtps[0]!.otp;

		const tables = mockPrisma._tables as Record<string, Row[]>;
		for (const v of tables.verification!) {
			v.expiresAt = new Date(Date.now() - 10_000);
		}

		const verifyRes = await request(app)
			.post("/api/auth/email-otp/verify-email")
			.send({ email: "expired@example.com", otp });

		expect(verifyRes.status).toBe(400);
	});

	it("invalidates OTP after 3 failed attempts", async () => {
		await signupUser("attempts@example.com");
		const realOtp = sentOtps[0]!.otp;

		for (let i = 0; i < 3; i++) {
			const bad = await request(app)
				.post("/api/auth/email-otp/verify-email")
				.send({ email: "attempts@example.com", otp: "000000" });
			expect(bad.status).toBe(400);
		}

		const fourth = await request(app)
			.post("/api/auth/email-otp/verify-email")
			.send({ email: "attempts@example.com", otp: realOtp });

		expect(fourth.status).toBe(403);
	});

	it("enforces 60s resend cooldown per email", async () => {
		await signupUser("cooldown@example.com");

		const firstResend = await request(app)
			.post("/api/auth/email-otp/send-verification-otp")
			.send({ email: "cooldown@example.com", type: "email-verification" });
		expect(firstResend.status).toBe(200);

		const secondResend = await request(app)
			.post("/api/auth/email-otp/send-verification-otp")
			.send({ email: "cooldown@example.com", type: "email-verification" });
		expect(secondResend.status).toBe(429);
	});

	it("resends OTP on re-signup while unverified and returns generic response when verified", async () => {
		const first = await signupUser("resignup@example.com");
		expect(first.status).toBe(200);
		expect(sentOtps).toHaveLength(1);

		const second = await signupUser("resignup@example.com");
		expect(second.status).toBe(200);
		expect(sentOtps).toHaveLength(2);

		const latestOtp = sentOtps[1]!.otp;
		const verifyRes = await request(app)
			.post("/api/auth/email-otp/verify-email")
			.send({ email: "resignup@example.com", otp: latestOtp });
		expect(verifyRes.status).toBe(200);

		const third = await signupUser("resignup@example.com");
		expect(third.status).toBe(200);
		expect(sentOtps).toHaveLength(2);
	});

	it("rejects onboarding without a verified session (401 unauthenticated, 403 unverified)", async () => {
		const unauth = await request(app).post("/api/users/onboarding").send({
			accountType: "INDIVIDUAL",
			firstName: "Jane",
			lastName: "Doe",
			jobRole: "engineer",
			industry: "technology",
		});
		expect(unauth.status).toBe(401);

		await signupUser("unverified-onboard@example.com");
		const tables = mockPrisma._tables as Record<string, Row[]>;
		const unverifiedUser = tables.user![0]!;
		vi.spyOn(auth.api, "getSession").mockResolvedValueOnce({
			user: {
				id: unverifiedUser.id as string,
				email: unverifiedUser.email as string,
				name: unverifiedUser.name as string,
				emailVerified: false,
				image: null,
				createdAt: new Date(),
				updatedAt: new Date(),
				termsAcceptedAt: new Date(),
			},
			session: {
				id: generateUuidV7(),
				userId: unverifiedUser.id as string,
				token: "unverified-session-token",
				expiresAt: new Date(Date.now() + 3_600_000),
				createdAt: new Date(),
				updatedAt: new Date(),
				ipAddress: null,
				userAgent: null,
				activeOrganizationId: null,
				activeWorkspaceId: null,
			},
		} as never);

		const unverifiedRes = await request(app)
			.post("/api/users/onboarding")
			.send({
				accountType: "INDIVIDUAL",
				firstName: "Jane",
				lastName: "Doe",
				jobRole: "engineer",
				industry: "technology",
			});
		expect(unverifiedRes.status).toBe(403);
	});

	it("completes onboarding once and returns 409 on second attempt", async () => {
		await signupUser("onboard@example.com");
		const otp = sentOtps[0]!.otp;

		const verifyRes = await request(app)
			.post("/api/auth/email-otp/verify-email")
			.send({ email: "onboard@example.com", otp });
		expect(verifyRes.body).toMatchObject({ status: true });
		expect(verifyRes.status).toBe(200);

		const cookies = verifyRes.headers["set-cookie"];
		expect(cookies).toBeDefined();

		const onboardRes = await request(app)
			.post("/api/users/onboarding")
			.set("Cookie", cookies!)
			.send({
				accountType: "ORGANIZATION",
				firstName: "John",
				lastName: "Doe",
				jobRole: "product-manager",
				industry: "technology",
				organizationName: "Acme Corp",
				organizationWebsiteUrl: "https://acme.example.com",
			});

		expect(onboardRes.status).toBe(201);
		expect(onboardRes.body.success).toBe(true);
		expect(onboardRes.body.data.workspaceId).toBeTruthy();
		expect(onboardRes.body.data.organizationId).toBeTruthy();
		expect(onboardRes.body.data.profile.firstName).toBe("John");
		expect(sentWelcomes).toEqual([
			{ email: "onboard@example.com", userName: "John Doe" },
		]);

		const secondOnboard = await request(app)
			.post("/api/users/onboarding")
			.set("Cookie", cookies!)
			.send({
				accountType: "INDIVIDUAL",
				firstName: "John",
				lastName: "Doe",
				jobRole: "product-manager",
				industry: "technology",
			});
		expect(secondOnboard.status).toBe(409);
		expect(secondOnboard.body.success).toBe(false);
		expect(secondOnboard.body.error.code).toBe("CONFLICT");
		expect(typeof secondOnboard.body.error.message).toBe("string");
	});

	it("normalizes a company website entered without a scheme", async () => {
		await signupUser("website@example.com");
		const otp = sentOtps[0]!.otp;

		const verifyRes = await request(app)
			.post("/api/auth/email-otp/verify-email")
			.send({ email: "website@example.com", otp });
		const cookies = verifyRes.headers["set-cookie"];
		expect(cookies).toBeDefined();

		const onboardRes = await request(app)
			.post("/api/users/onboarding")
			.set("Cookie", cookies!)
			.send({
				accountType: "ORGANIZATION",
				firstName: "Jane",
				lastName: "Doe",
				jobRole: "product-manager",
				industry: "technology",
				organizationName: "Acme Corp",
				organizationWebsiteUrl: "acme.example.com",
			});

		expect(onboardRes.status).toBe(201);
		const tables = mockPrisma._tables as Record<string, Row[]>;
		expect(tables.organization?.[0]?.websiteUrl).toBe(
			"https://acme.example.com",
		);
	});

	it("signup with inviteToken ignores a different email in the body and links invitedUserId", async () => {
		const rawToken = "invite-token-override-test";
		const invId = generateUuidV7();
		const tables = mockPrisma._tables as Record<string, Row[]>;
		tables.invitation?.push({
			id: invId,
			email: "locked@acme.com",
			type: "ORG_MEMBER",
			status: "PENDING",
			role: "ADMIN",
			orgId: generateUuidV7(),
			invitedById: generateUuidV7(),
			invitedUserId: null,
			tokenHash: hashInviteToken(rawToken),
			expiresAt: new Date(Date.now() + 86_400_000),
			acceptedAt: null,
			revokedAt: null,
			createdAt: new Date(),
			updatedAt: new Date(),
		});

		const res = await request(app).post("/api/auth/sign-up/email").send({
			email: "attacker@evil.com",
			inviteToken: rawToken,
			password: "Password123!",
			name: "Locked User",
			termsAccepted: true,
		});

		expect(res.status).toBe(200);
		expect(tables.user?.[0]?.email).toBe("locked@acme.com");
		expect(tables.invitation?.[0]?.invitedUserId).toBe(tables.user?.[0]?.id);
	});

	it("normal signup without inviteToken voids any PENDING invite for that email as EXPIRED", async () => {
		const tables = mockPrisma._tables as Record<string, Row[]>;
		tables.invitation?.push({
			id: generateUuidV7(),
			email: "voidme@acme.com",
			type: "ORG_MEMBER",
			status: "PENDING",
			role: "USER",
			orgId: generateUuidV7(),
			invitedById: generateUuidV7(),
			invitedUserId: null,
			tokenHash: hashInviteToken("void-token"),
			expiresAt: new Date(Date.now() + 86_400_000),
			acceptedAt: null,
			revokedAt: null,
			createdAt: new Date(),
			updatedAt: new Date(),
		});

		const res = await signupUser("voidme@acme.com");
		expect(res.status).toBe(200);
		expect(tables.invitation?.[0]?.status).toBe("EXPIRED");
	});
});
