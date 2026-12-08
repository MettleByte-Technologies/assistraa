import { toNodeHandler } from "better-auth/node";
import cors from "cors";
import express, { type Express } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { env } from "./config/env";
import { auth } from "./lib/auth";
import { logger } from "./lib/logger";
import { errorHandler } from "./middlewares/error-handler";
import { usersRoutes } from "./modules/users/users.routes";
import { workspacesRoutes } from "./modules/workspaces/workspaces.routes";

export const app: Express = express();

app.use(pinoHttp({ logger }));
app.use(helmet());
app.use(
	cors({
		origin: env.WEB_URL,
		credentials: true,
	}),
);
app.use(
	rateLimit({
		windowMs: 15 * 60 * 1000,
		limit: 300,
	}),
);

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

// Per-IP limits on signup and OTP verification, mounted before Better Auth
app.post("/api/auth/sign-up/email", signupIpLimiter);
app.post("/api/auth/email-otp/verify-email", verifyIpLimiter);

// Mount Better Auth before express.json() so auth request bodies are not pre-parsed
app.all("/api/auth/*splat", toNodeHandler(auth));
app.use(express.json());

app.use("/api/users", usersRoutes);
app.use("/api/workspaces", workspacesRoutes);

app.get("/health", (_req, res) => {
	res.json({ status: "ok" });
});

app.use(errorHandler);
