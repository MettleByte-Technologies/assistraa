import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { env } from "../config/env";
import { PrismaClient } from "../generated/prisma/client";
import { instrumentPgPool } from "./db-metrics";

export const DEFAULT_TX_OPTIONS = {
	maxWait: 10_000,
	timeout: 30_000,
} as const;

const pool = instrumentPgPool(
	new Pool({
		connectionString: env.resolvedDatabaseUrl,
		max: 10,
		idleTimeoutMillis: 20_000,
		connectionTimeoutMillis: 10_000,
		keepAlive: true,
	}),
);

const adapter = new PrismaPg(pool, { disposeExternalPool: true });

export const prisma = new PrismaClient({
	adapter,
	transactionOptions: DEFAULT_TX_OPTIONS,
});
