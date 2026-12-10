"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authKeys } from "@/features/auth/hooks";
import { workspaceKeys } from "@/features/workspaces/hooks";
import {
	deleteOrgUser,
	fetchWorkspaceUsers,
	resendWorkspaceInvitation,
	revokeWorkspaceInvitation,
	submitOnboarding,
	updateOrgUser,
} from "./api";

export const userKeys = {
	all: ["users"] as const,
	list: (workspaceId: string | null) =>
		[...userKeys.all, "list", workspaceId] as const,
};

export function useWorkspaceUsersQuery(
	workspaceId: string | null,
	enabled = true,
) {
	return useQuery({
		queryKey: userKeys.list(workspaceId),
		queryFn: () => fetchWorkspaceUsers(workspaceId),
		enabled,
	});
}

export function useOnboardingMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: submitOnboarding,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: authKeys.me() });
		},
	});
}

export function useUpdateOrgUserMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: updateOrgUser,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: userKeys.all });
			void queryClient.invalidateQueries({ queryKey: workspaceKeys.all });
		},
	});
}

export function useDeleteOrgUserMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: deleteOrgUser,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: userKeys.all });
			void queryClient.invalidateQueries({ queryKey: workspaceKeys.all });
		},
	});
}

export function useResendInvitationMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: resendWorkspaceInvitation,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: userKeys.all });
		},
	});
}

export function useRevokeInvitationMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: revokeWorkspaceInvitation,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: userKeys.all });
		},
	});
}
