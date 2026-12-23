"use client";

import {
	keepPreviousData,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { authKeys } from "@/features/auth/hooks";
import { workspaceKeys } from "@/features/workspaces/hooks";
import type { WorkspaceUsersQuery } from "./api";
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
	list: (params: WorkspaceUsersQuery) =>
		[...userKeys.all, "list", params] as const,
};

export function useWorkspaceUsersQuery(
	params: WorkspaceUsersQuery,
	enabled = true,
) {
	return useQuery({
		queryKey: userKeys.list(params),
		queryFn: () => fetchWorkspaceUsers(params),
		enabled,
		placeholderData: keepPreviousData,
	});
}

export function useOnboardingMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: submitOnboarding,
		onSuccess: async () => {
			await Promise.all([
				queryClient.invalidateQueries({ queryKey: authKeys.me() }),
				queryClient.invalidateQueries({ queryKey: workspaceKeys.all }),
			]);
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
