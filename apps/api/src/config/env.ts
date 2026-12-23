import { z } from "zod";

const envSchema = z
	.object({
		NODE_ENV: z
			.enum(["development", "production", "test"])
			.default("development"),
		PORT: z.coerce.number().int().positive().default(4000),
		WEB_URL: z.url().default("http://localhost:3000"),
		DB_PROVIDER: z.enum(["local", "supabase"]).default("local"),
		DATABASE_URL: z.url(),
		DIRECT_URL: z.url().optional(),
		SUPABASE_DATABASE_URL: z.url().optional(),
		SUPABASE_DIRECT_URL: z.url().optional(),
		BETTER_AUTH_SECRET: z.string().min(32),
		BETTER_AUTH_URL: z.url().default("http://localhost:4000"),
		RESEND_API_KEY: z.string().min(1),
		RESEND_FROM_EMAIL: z.string().min(1),
		APP_URL: z.url(),
		SUPPORT_EMAIL: z.email(),
		DEMO_BOOKING_URL: z.url(),
		IMAGE_STORAGE_PROVIDER: z.enum(["imagekit"]).default("imagekit"),
		IMAGEKIT_PUBLIC_KEY: z.string().min(1).optional(),
		IMAGEKIT_PRIVATE_KEY: z.string().min(1).optional(),
		IMAGEKIT_URL_ENDPOINT: z.url().optional(),
		COOKIE_DOMAIN: z.string().trim().min(1).optional(),
		TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).optional(),
		REPORT_FINALIZE_TX_TIMEOUT_MS: z.coerce
			.number()
			.int()
			.positive()
			.default(120_000),
	})
	.superRefine((data, ctx) => {
		if (data.NODE_ENV === "test") return;

		if (data.DB_PROVIDER === "supabase") {
			const required = [
				"SUPABASE_DATABASE_URL",
				"SUPABASE_DIRECT_URL",
			] as const;
			for (const key of required) {
				if (!data[key]) {
					ctx.addIssue({
						code: "custom",
						path: [key],
						message: `${key} is required when DB_PROVIDER is "supabase"`,
					});
				}
			}
		}

		if (data.IMAGE_STORAGE_PROVIDER === "imagekit") {
			const required = [
				"IMAGEKIT_PUBLIC_KEY",
				"IMAGEKIT_PRIVATE_KEY",
				"IMAGEKIT_URL_ENDPOINT",
			] as const;
			for (const key of required) {
				if (!data[key]) {
					ctx.addIssue({
						code: "custom",
						path: [key],
						message: `${key} is required when IMAGE_STORAGE_PROVIDER is "imagekit"`,
					});
				}
			}
		}
	});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
	console.error("Invalid environment variables:", z.treeifyError(parsed.error));
	process.exit(1);
}

const data = parsed.data;

const resolvedDatabaseUrl =
	data.DB_PROVIDER === "supabase" && data.SUPABASE_DATABASE_URL
		? data.SUPABASE_DATABASE_URL
		: data.DATABASE_URL;

const resolvedDirectUrl =
	data.DB_PROVIDER === "supabase" && data.SUPABASE_DIRECT_URL
		? data.SUPABASE_DIRECT_URL
		: (data.DIRECT_URL ?? data.DATABASE_URL);

const resolvedTrustProxyHops =
	data.TRUST_PROXY_HOPS ?? (data.NODE_ENV === "production" ? 3 : 1);

export const env = {
	...data,
	resolvedDatabaseUrl,
	resolvedDirectUrl,
	resolvedTrustProxyHops,
};
