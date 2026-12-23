"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	fetchCurrentUser,
	loginWithPassword,
	logout,
	lookupInvitation,
	requestPasswordReset,
	resendLoginOtp,
	resendSignupOtp,
	resetPassword,
	signUpWithEmail,
	verifyLoginOtp,
	verifySignupOtp,
} from "./api";

export const authKeys = {
	all: ["auth"] as const,
	me: () => [...authKeys.all, "me"] as const,
	inviteLookup: (token: string | null) =>
		[...authKeys.all, "invite-lookup", token] as const,
};

export function useInvitationLookupQuery(token: string | null) {
	return useQuery({
		queryKey: authKeys.inviteLookup(token),
		queryFn: () => lookupInvitation(token ?? ""),
		enabled: Boolean(token),
		retry: false,
	});
}

export function useCurrentUser(enabled = true) {
	return useQuery({
		queryKey: authKeys.me(),
		queryFn: fetchCurrentUser,
		enabled,
	});
}

export function useSignUpMutation() {
	return useMutation({
		mutationFn: signUpWithEmail,
	});
}

export function useVerifySignupOtpMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: verifySignupOtp,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: authKeys.me() });
		},
	});
}

export function useResendSignupOtpMutation() {
	return useMutation({
		mutationFn: resendSignupOtp,
	});
}

export function useLoginMutation() {
	return useMutation({
		mutationFn: loginWithPassword,
	});
}

export function useVerifyLoginOtpMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: verifyLoginOtp,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: authKeys.me() });
		},
	});
}

export function useResendLoginOtpMutation() {
	return useMutation({
		mutationFn: resendLoginOtp,
	});
}

export function useForgotPasswordMutation() {
	return useMutation({
		mutationFn: requestPasswordReset,
	});
}

export function useResetPasswordMutation() {
	return useMutation({
		mutationFn: resetPassword,
	});
}

export function useLogoutMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: async () => {
			await queryClient.cancelQueries({ queryKey: authKeys.me() });
			return logout();
		},
		onSuccess: () => {
			queryClient.setQueryData(authKeys.me(), null);
			queryClient.removeQueries({
				predicate: (query) =>
					query.queryKey[0] !== authKeys.all[0] ||
					query.queryKey[1] !== "me",
			});
		},
	});
}
