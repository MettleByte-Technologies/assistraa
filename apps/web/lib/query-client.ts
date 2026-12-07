import { QueryClient } from "@tanstack/react-query";
import axios from "axios";

export function createQueryClient() {
	return new QueryClient({
		defaultOptions: {
			queries: {
				staleTime: 60 * 1000,
				retry: (failureCount, error) => {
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
