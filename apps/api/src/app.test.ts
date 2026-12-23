import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { app, createApp } from "./app";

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

	it("sends Access-Control-Max-Age 86400 on CORS preflight", async () => {
		const res = await request(app)
			.options("/health")
			.set("Origin", "http://localhost:3000")
			.set("Access-Control-Request-Method", "PATCH");
		expect(res.status).toBe(204);
		expect(res.headers["access-control-max-age"]).toBe("86400");
	});

	it("resolves real client IP across 3 proxy hops (client, Cloudflare, Render)", async () => {
		const created = createApp({ trustProxyHops: 3 });
		expect(created.get("trust proxy")).toBe(3);

		const probeApp = express();
		probeApp.set("trust proxy", created.get("trust proxy"));
		probeApp.get("/__test-ip", (req, res) => {
			res.json({ ip: req.ip });
		});

		const res = await request(probeApp)
			.get("/__test-ip")
			.set("X-Forwarded-For", "198.51.100.24, 172.64.1.1, 10.0.0.5");
		expect(res.status).toBe(200);
		expect(res.body.ip).toBe("198.51.100.24");
	});
});
