import type { ApiSuccessResponse } from "@workspace/shared";
import type { Response } from "express";

export function sendSuccess<T>(
	res: Response,
	data: T,
	status = 200,
	message?: string,
): void {
	const body: ApiSuccessResponse<T> = message
		? { success: true, data, message }
		: { success: true, data };
	res.status(status).json(body);
}
