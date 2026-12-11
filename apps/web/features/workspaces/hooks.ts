"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CurrentUser } from "@/features/auth/api";
import { authKeys } from "@/features/auth/hooks";
import {
	createBatchInvitations,
	createWorkspace,
	deleteWorkspace,
	fetchWorkspaces,
	switchWorkspace,
	updateWorkspace,
} from "./api";

export const workspaceKeys = {
	all: ["workspaces"] as const,
	list: () => [...workspaceKeys.all, "list"] as const,
	invitations: () => [...workspaceKeys.all, "invitations"] as const,
};

export function useWorkspacesQuery(enabled = true) {
	return useQuery({
		queryKey: workspaceKeys.list(),
		queryFn: fetchWorkspaces,
		enabled,
	});
}

export function useCreateWorkspaceMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: createWorkspace,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: authKeys.me() });
			void queryClient.invalidateQueries({ queryKey: workspaceKeys.all });
		},
	});
}

export function useUpdateWorkspaceMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: updateWorkspace,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: workspaceKeys.all });
		},
	});
}

export function useDeleteWorkspaceMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: deleteWorkspace,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: authKeys.me() });
			void queryClient.invalidateQueries({ queryKey: workspaceKeys.all });
		},
	});
}

export const SWITCH_WORKSPACE_MUTATION_KEY = ["switch-workspace"] as const;

export function useSwitchWorkspaceMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationKey: SWITCH_WORKSPACE_MUTATION_KEY,
		mutationFn: switchWorkspace,
		onSuccess: async ({ activeWorkspaceId }) => {
			queryClient.setQueryData<CurrentUser>(authKeys.me(), (currentUser) =>
				currentUser ? { ...currentUser, activeWorkspaceId } : currentUser,
			);

			await Promise.all([
				queryClient.invalidateQueries({ queryKey: authKeys.me() }),
				queryClient.invalidateQueries({ queryKey: workspaceKeys.all }),
				queryClient.invalidateQueries({ queryKey: ["users"] }),
			]);
		},
	});
}

export function useCreateInvitationsMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: createBatchInvitations,
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: ["users"],
			});
		},
	});
}
