import { AsyncLocalStorage } from "node:async_hooks";
import type { IncomingMessage } from "node:http";
import type { Pool, PoolClient } from "pg";

export interface DbRequestMetrics {
	dbQueries: number;
	dbMs: number;
}

const storage = new AsyncLocalStorage<DbRequestMetrics>();
const inPoolQuery = new AsyncLocalStorage<boolean>();
const requestMetricsMap = new WeakMap<IncomingMessage, DbRequestMetrics>();
const instrumentedClients = new WeakSet<PoolClient>();

export function createDbRequestMetrics(
	req?: IncomingMessage,
): DbRequestMetrics {
	const metrics: DbRequestMetrics = { dbQueries: 0, dbMs: 0 };
	if (req) {
		requestMetricsMap.set(req, metrics);
	}
	return metrics;
}

export function getRequestDbMetrics(req: IncomingMessage): {
	dbQueries: number;
	dbMs: number;
} {
	const metrics = requestMetricsMap.get(req);
	if (!metrics) {
		return { dbQueries: 0, dbMs: 0 };
	}
	return {
		dbQueries: metrics.dbQueries,
		dbMs: Math.round(metrics.dbMs * 100) / 100,
	};
}

export function runWithDbMetrics<T>(metrics: DbRequestMetrics, fn: () => T): T {
	return storage.run(metrics, fn);
}

/**
 * Runs an async function inside a fresh DB query metrics context and returns
 * both its result and the total DB queries / time recorded on the pool.
 */
export async function measureDbQueries<T>(
	fn: () => Promise<T>,
): Promise<{ result: T; dbQueries: number; dbMs: number }> {
	const metrics: DbRequestMetrics = { dbQueries: 0, dbMs: 0 };
	const result = await storage.run(metrics, fn);
	return {
		result,
		dbQueries: metrics.dbQueries,
		dbMs: Math.round(metrics.dbMs * 100) / 100,
	};
}

function recordQuery(store: DbRequestMetrics | undefined, durationMs: number) {
	if (!store) return;
	store.dbQueries += 1;
	store.dbMs += durationMs;
}

function wrapQueryMethod(
	target: { query: (...args: unknown[]) => unknown },
	shouldCount: () => boolean,
): (...args: unknown[]) => unknown {
	const origQuery = target.query.bind(target);
	return (...args: unknown[]) => {
		const store = shouldCount() ? storage.getStore() : undefined;
		if (!store) {
			return origQuery(...args);
		}

		const startedAt = performance.now();
		const lastArg = args[args.length - 1];
		if (typeof lastArg === "function") {
			const cb = lastArg as (...cbArgs: unknown[]) => void;
			const wrappedArgs = [
				...args.slice(0, -1),
				(...cbArgs: unknown[]) => {
					recordQuery(store, performance.now() - startedAt);
					cb(...cbArgs);
				},
			];
			return origQuery(...wrappedArgs);
		}

		const result = origQuery(...args);
		if (
			result !== null &&
			typeof result === "object" &&
			"then" in result &&
			typeof (result as Promise<unknown>).then === "function"
		) {
			return (result as Promise<unknown>).finally(() => {
				recordQuery(store, performance.now() - startedAt);
			});
		}

		recordQuery(store, performance.now() - startedAt);
		return result;
	};
}

function instrumentClient(client: PoolClient): void {
	if (instrumentedClients.has(client)) return;
	instrumentedClients.add(client);
	client.query = wrapQueryMethod(
		client as unknown as { query: (...args: unknown[]) => unknown },
		() => !inPoolQuery.getStore(),
	) as PoolClient["query"];
}

/**
 * Instruments a pg.Pool so every query executed directly via pool.query or via
 * checked-out PoolClients (including BEGIN/COMMIT) increments the active
 * AsyncLocalStorage request counters without double-counting.
 */
export function instrumentPgPool(pool: Pool): Pool {
	const origPoolQuery = wrapQueryMethod(
		pool as unknown as { query: (...args: unknown[]) => unknown },
		() => true,
	);
	pool.query = ((...args: unknown[]) =>
		inPoolQuery.run(true, () => origPoolQuery(...args))) as Pool["query"];

	const origConnect = pool.connect.bind(pool) as (
		cb?: (err: Error | undefined, client: PoolClient, done: () => void) => void,
	) => unknown;
	pool.connect = ((
		cb?: (err: Error | undefined, client: PoolClient, done: () => void) => void,
	) => {
		const snapshot = AsyncLocalStorage.snapshot();
		if (typeof cb === "function") {
			return origConnect((err, client, done) => {
				if (!err && client) {
					instrumentClient(client);
				}
				snapshot(cb, err, client, done);
			});
		}
		const promise = origConnect() as Promise<PoolClient>;
		return promise.then((client) => {
			instrumentClient(client);
			return client;
		});
	}) as Pool["connect"];

	pool.on("connect", (client) => {
		instrumentClient(client);
	});
	return pool;
}
