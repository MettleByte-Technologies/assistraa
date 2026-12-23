import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		exclude: ["src/**/*.db.test.ts", "**/node_modules/**"],
		env: {
			NODE_ENV: "test",
			WEB_URL: "http://localhost:3000",
			DATABASE_URL: "postgresql://postgres:test@localhost:5432/assistra_test",
			BETTER_AUTH_SECRET: "test-secret-for-vitest-at-least-32-chars",
			BETTER_AUTH_URL: "http://localhost:4000",
			RESEND_API_KEY: "re_test_key",
			RESEND_FROM_EMAIL: "Assistra <no-reply@assistra.ai>",
			APP_URL: "http://localhost:3000",
			SUPPORT_EMAIL: "support@assistra.ai",
			DEMO_BOOKING_URL: "http://localhost:3000/demo",
		},
	},
});
