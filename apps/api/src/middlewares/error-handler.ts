import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "../lib/app-error";
import { logger } from "../lib/logger";

export function errorHandler(
	err: unknown,
	_req: Request,
	res: Response,
	_next: NextFunction,
): void {
	if (err instanceof AppError) {
		res.status(err.status).json({ error: err.message });
		return;
	}

	if (err instanceof ZodError) {
		res.status(400).json({
			error: "Invalid input",
			issues: err.issues,
		});
		return;
	}

	logger.error({ err }, "Unhandled request error");
	res.status(500).json({ error: "Internal server error" });
}
