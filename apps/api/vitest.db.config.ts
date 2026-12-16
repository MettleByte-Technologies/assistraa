import dotenv from "dotenv";
import { defineConfig } from "vitest/config";

dotenv.config({ path: ".env.test", override: true });

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
	throw new Error("test:db requires DATABASE_URL in apps/api/.env.test");
}

const dbName = new URL(dbUrl).pathname.replace(/^\//, "");
if (!dbName.endsWith("_test")) {
	throw new Error(
		`Refusing to run test:db against "${dbName}": database name must end with "_test"`,
	);
}

export default defineConfig({
	test: {
		include: ["src/**/*.db.test.ts"],
		testTimeout: 30_000,
	},
});
