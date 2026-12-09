import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "./app";

describe("GET /health", () => {
	it("returns 200 and structured { success: true, data: { status: 'ok' } }", async () => {
		const res = await request(app).get("/health");
		expect(res.status).toBe(200);
		expect(res.body).toEqual({ success: true, data: { status: "ok" } });
	});

	it("returns 404 structured error for unknown routes", async () => {
		const res = await request(app).get("/api/does-not-exist");
		expect(res.status).toBe(404);
		expect(res.body).toEqual({
			success: false,
			error: {
				code: "NOT_FOUND",
				message: "Route not found",
			},
		});
	});
});
