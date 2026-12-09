"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { authKeys } from "@/features/auth/hooks";
import { submitOnboarding } from "./api";

export function useOnboardingMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: submitOnboarding,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: authKeys.me() });
		},
	});
}
