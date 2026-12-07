import { toNodeHandler } from "better-auth/node";
import cors from "cors";
import express, { type Express } from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { env } from "./config/env";
import { auth } from "./lib/auth";
import { logger } from "./lib/logger";
import { usersRouter } from "./modules/users/users.router";
import { workspacesRouter } from "./modules/workspaces/workspaces.router";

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
// Mount Better Auth before express.json() so auth request bodies are not pre-parsed
app.all("/api/auth/*splat", toNodeHandler(auth));
app.use(express.json());

app.use("/api/users", usersRouter);
app.use("/api/workspaces", workspacesRouter);

app.get("/health", (_req, res) => {
	res.json({ status: "ok" });
});
