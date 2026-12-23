import { Writable } from "node:stream";
import pino from "pino";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../app";
import { measureDbQueries, runWithDbMetrics } from "./db-metrics";
import { DEFAULT_TX_OPTIONS } from "./prisma";

describe("db-metrics and pino-http instrumentation", () => {
	it("includes dbQueries and dbMs on pino-http request logs", async () => {
		const chunks: string[] = [];
		const stream = new Writable({
			write(chunk, _encoding, callback) {
				chunks.push(chunk.toString("utf8"));
				callback();
			},
		});
		const testLogger = pino({ level: "info" }, stream);
		const testApp = createApp({ logger: testLogger });

		const res = await request(testApp).get("/health");
		expect(res.status).toBe(200);

		const lines = chunks
			.join("")
			.trim()
			.split("\n")
			.filter(Boolean)
			.map((line) => JSON.parse(line) as Record<string, unknown>);

		const reqLog = lines.find((entry) => entry.msg === "request completed");
		expect(reqLog).toBeDefined();
		expect(reqLog?.dbQueries).toBe(0);
		expect(reqLog?.dbMs).toBe(0);
	});

	it("isolates AsyncLocalStorage metrics per request/measurement", async () => {
		const [a, b] = await Promise.all([
			measureDbQueries(async () => {
				await new Promise((resolve) => setTimeout(resolve, 10));
				return "a";
			}),
			runWithDbMetrics({ dbQueries: 3, dbMs: 12.345 }, async () => {
				return "b";
			}),
		]);

		expect(a).toEqual({ result: "a", dbQueries: 0, dbMs: 0 });
		expect(b).toBe("b");
	});

	it("configures Prisma interactive transaction defaults for live latency", () => {
		expect(DEFAULT_TX_OPTIONS).toEqual({
			maxWait: 10_000,
			timeout: 30_000,
		});
	});
});
