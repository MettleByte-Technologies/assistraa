import type { ApiErrorIssue, ApiErrorResponse } from "@workspace/shared";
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
		const body: ApiErrorResponse = {
			success: false,
			error: {
				code: err.code,
				message: err.message,
				...(err.details ? { details: err.details } : {}),
			},
		};
		res.status(err.status).json(body);
		return;
	}

	if (err instanceof ZodError) {
		const issues: ApiErrorIssue[] = err.issues.map((issue) => ({
			path: issue.path.filter(
				(segment): segment is string | number =>
					typeof segment === "string" || typeof segment === "number",
			),
			message: issue.message,
		}));
		const body: ApiErrorResponse = {
			success: false,
			error: {
				code: "VALIDATION_ERROR",
				message: "Invalid input",
				issues,
			},
		};
		res.status(400).json(body);
		return;
	}

	if (
		typeof err === "object" &&
		err !== null &&
		(("type" in err && err.type === "entity.too.large") ||
			("status" in err && err.status === 413))
	) {
		const body: ApiErrorResponse = {
			success: false,
			error: {
				code: "PAYLOAD_TOO_LARGE",
				message: "Request body too large",
			},
		};
		res.status(413).json(body);
		return;
	}

	if (
		err instanceof SyntaxError &&
		"status" in err &&
		err.status === 400 &&
		"body" in err
	) {
		const body: ApiErrorResponse = {
			success: false,
			error: {
				code: "VALIDATION_ERROR",
				message: "Invalid JSON body",
			},
		};
		res.status(400).json(body);
		return;
	}

	logger.error({ err }, "Unhandled request error");
	const body: ApiErrorResponse = {
		success: false,
		error: {
			code: "INTERNAL_ERROR",
			message: "Internal server error",
		},
	};
	res.status(500).json(body);
}
