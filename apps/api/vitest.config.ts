import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		env: {
			NODE_ENV: "test",
			WEB_URL: "http://localhost:3000",
			DATABASE_URL: "postgresql://postgres:test@localhost:5432/assistra_test",
			BETTER_AUTH_SECRET: "test-secret-for-vitest-at-least-32-chars",
			BETTER_AUTH_URL: "http://localhost:4000",
		},
	},
});
