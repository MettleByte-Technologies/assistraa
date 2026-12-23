import { QueryClient } from "@tanstack/react-query";
import axios from "axios";
import { ApiError } from "./axios";

export function createQueryClient() {
	return new QueryClient({
		defaultOptions: {
			queries: {
				staleTime: 60 * 1000,
				refetchOnWindowFocus: false,
				retry: (failureCount, error) => {
					if (
						error instanceof ApiError &&
						error.status >= 400 &&
						error.status < 500
					) {
						return false;
					}
					if (
						axios.isAxiosError(error) &&
						error.response &&
						error.response.status >= 400 &&
						error.response.status < 500
					) {
						return false;
					}
					return failureCount < 3;
				},
			},
		},
	});
}
