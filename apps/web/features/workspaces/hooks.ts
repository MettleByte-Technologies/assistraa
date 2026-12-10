"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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

export function useSwitchWorkspaceMutation() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: switchWorkspace,
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: authKeys.me() });
			void queryClient.invalidateQueries({ queryKey: workspaceKeys.all });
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
