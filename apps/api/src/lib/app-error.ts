const STATUS_ERROR_CODES: Record<number, string> = {
	400: "BAD_REQUEST",
	401: "UNAUTHORIZED",
	403: "FORBIDDEN",
	404: "NOT_FOUND",
	409: "CONFLICT",
	422: "UNPROCESSABLE_ENTITY",
	429: "TOO_MANY_REQUESTS",
};

export class AppError extends Error {
	public readonly code: string;

	constructor(
		public readonly status: number,
		message: string,
		code?: string,
		public readonly details?: Record<string, unknown>,
	) {
		super(message);
		this.name = "AppError";
		this.code = code ?? STATUS_ERROR_CODES[status] ?? "APP_ERROR";
	}
}
