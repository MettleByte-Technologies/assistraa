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
			SMTP_HOST: "smtp.test.local",
			SMTP_PORT: "587",
			SMTP_USER: "test@assistra.ai",
			SMTP_PASS: "test-pass",
			SMTP_FROM: "Assistra <no-reply@assistra.ai>",
			APP_URL: "http://localhost:3000",
			SUPPORT_EMAIL: "support@assistra.ai",
			DEMO_BOOKING_URL: "http://localhost:3000/demo",
		},
	},
});
