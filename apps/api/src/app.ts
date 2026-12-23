import { toNodeHandler } from "better-auth/node";
import cors from "cors";
import express, { type Express } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import type { Logger } from "pino";
import { pinoHttp } from "pino-http";
import { env } from "./config/env";
import { AppError } from "./lib/app-error";
import { auth } from "./lib/auth";
import {
	createDbRequestMetrics,
	getRequestDbMetrics,
	runWithDbMetrics,
} from "./lib/db-metrics";
import { logger } from "./lib/logger";
import { sendSuccess } from "./lib/response";
import {
	createImageStorageRegistry,
	type ImageStorageRegistry,
} from "./lib/storage/storage-registry";
import { errorHandler } from "./middlewares/error-handler";
import { invitationsRoutes } from "./modules/invitations/invitations.routes";
import { downloadReportExportByTokenController } from "./modules/reports/reports.controller";
import { extendExportTimeout } from "./modules/reports/reports.routes";
import { usersRoutes } from "./modules/users/users.routes";
import { createWorkspacesRoutes } from "./modules/workspaces/workspaces.routes";

export function createApp(deps?: {
	imageStorageRegistry?: ImageStorageRegistry;
	logger?: Logger;
	trustProxyHops?: number;
}): Express {
	const imageStorageRegistry =
		deps?.imageStorageRegistry ?? createImageStorageRegistry(env);
	const requestLogger = deps?.logger ?? logger;
	const app: Express = express();

	app.set("trust proxy", deps?.trustProxyHops ?? env.resolvedTrustProxyHops);
	app.use((req, _res, next) => {
		const metrics = createDbRequestMetrics(req);
		runWithDbMetrics(metrics, next);
	});
	app.use(
		pinoHttp({
			logger: requestLogger,
			customSuccessObject: (req, _res, val: Record<string, unknown>) => ({
				...val,
				...getRequestDbMetrics(req),
			}),
			customErrorObject: (req, _res, _err, val: Record<string, unknown>) => ({
				...val,
				...getRequestDbMetrics(req),
			}),
		}),
	);
	app.use(helmet());
	app.use(
		cors({
			origin: env.WEB_URL.replace(/\/+$/, ""),
			credentials: true,
			exposedHeaders: ["Content-Disposition"],
			maxAge: 86_400,
		}),
	);
	const reportImportStatusPathRe =
		/^\/api\/workspaces\/[^/]+\/reports\/[^/]+\/imports\/[^/]+$/;
	const reportExportPathRe =
		/^\/api\/(?:exports\/download\/[^/]+|workspaces\/[^/]+\/reports\/[^/]+\/export\/(?:csv|pdf)\/ticket)$/;

	app.use(
		rateLimit({
			windowMs: 15 * 60 * 1,
			limit: 300,
			skip: (req) =>
				(req.method === "GET" && reportImportStatusPathRe.test(req.path)) ||
				reportExportPathRe.test(req.path),
		}),
	);

	const exportDownloadIpLimiter = rateLimit({
		windowMs: 60 * 1000,
		limit: 30,
		standardHeaders: true,
		legacyHeaders: false,
		message: {
			success: false,
			error: {
				code: "TOO_MANY_REQUESTS",
				message: "Too many download requests. Please try again in a minute.",
			},
		},
	});

	const signupIpLimiter = rateLimit({
		windowMs: 15 * 60 * 1000,
		limit: 20,
		standardHeaders: true,
		legacyHeaders: false,
	});

	const verifyIpLimiter = rateLimit({
		windowMs: 15 * 60 * 1000,
		limit: 30,
		standardHeaders: true,
		legacyHeaders: false,
	});

	const forgotPasswordIpLimiter = rateLimit({
		windowMs: 60 * 60 * 1000,
		limit: 15,
		standardHeaders: true,
		legacyHeaders: false,
	});

	// Per-IP limits on signup, OTP verification, and password reset, mounted before Better Auth
	app.post("/api/auth/sign-up/email", signupIpLimiter);
	app.post("/api/auth/email-otp/verify-email", verifyIpLimiter);
	app.post("/api/auth/request-password-reset", forgotPasswordIpLimiter);

	// Mount Better Auth before express.json() so auth request bodies are not pre-parsed
	app.all("/api/auth/*splat", toNodeHandler(auth));

	// Product create/update routes use their own larger JSON limit (256kb) in products.routes.ts
	const defaultJsonParser = express.json();
	const productWritePathRe = /^\/api\/workspaces\/[^/]+\/products(?:\/[^/]+)?$/;
	app.use((req, res, next) => {
		if (
			(req.method === "POST" || req.method === "PATCH") &&
			productWritePathRe.test(req.path) &&
			!req.path.endsWith("/copy")
		) {
			next();
			return;
		}
		defaultJsonParser(req, res, next);
	});

	app.use("/api/users", usersRoutes);
	app.use("/api/workspaces", createWorkspacesRoutes({ imageStorageRegistry }));
	app.use("/api/invitations", invitationsRoutes);
	app.get(
		"/api/exports/download/:token",
		exportDownloadIpLimiter,
		extendExportTimeout,
		downloadReportExportByTokenController,
	);

	app.get("/health", (_req, res) => {
		sendSuccess(res, { status: "ok" });
	});

	app.use((_req, _res, next) => {
		next(new AppError(404, "Route not found"));
	});

	app.use(errorHandler);
	return app;
}

export const app: Express = createApp();
