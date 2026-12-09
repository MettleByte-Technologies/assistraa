export interface ApiErrorIssue {
	path: (string | number)[];
	message: string;
}

export interface ApiErrorBody {
	code: string;
	message: string;
	issues?: ApiErrorIssue[];
}

export interface ApiSuccessResponse<T> {
	success: true;
	data: T;
	message?: string;
}

export interface ApiErrorResponse {
	success: false;
	error: ApiErrorBody;
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;
