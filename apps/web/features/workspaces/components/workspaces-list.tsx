"use client";

import { EditIcon, TrashIcon } from "@assistra/icons";
import { updateWorkspaceSchema } from "@workspace/shared";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Skeleton } from "@workspace/ui/components/skeleton";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";
import { RoleBadge } from "@/components/role-badge";
import type { WorkspaceSummary } from "@/features/workspaces/api";
import {
	useDeleteWorkspaceMutation,
	useUpdateWorkspaceMutation,
} from "@/features/workspaces/hooks";
import { ApiError } from "@/lib/axios";

interface WorkspacesListProps {
	workspaces: WorkspaceSummary[];
	isLoading: boolean;
	activeWorkspaceId: string | null;
}

function getWorkspaceInitials(name: string): string {
	const words = name.trim().split(/\s+/).filter(Boolean);
	if (words.length >= 2) {
		return `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}`.toUpperCase();
	}
	return name.trim().slice(0, 2).toUpperCase() || "WS";
}

export function WorkspacesList({
	workspaces,
	isLoading,
	activeWorkspaceId,
}: WorkspacesListProps) {
	const [editingId, setEditingId] = useState<string | null>(null);
	const [draftName, setDraftName] = useState("");
	const [editError, setEditError] = useState<string | null>(null);
	const [deletingWorkspace, setDeletingWorkspace] =
		useState<WorkspaceSummary | null>(null);

	const updateMutation = useUpdateWorkspaceMutation();
	const deleteMutation = useDeleteWorkspaceMutation();

	const startEdit = (workspace: WorkspaceSummary) => {
		setEditingId(workspace.id);
		setDraftName(workspace.name);
		setEditError(null);
	};

	const cancelEdit = () => {
		setEditingId(null);
		setDraftName("");
		setEditError(null);
	};

	const saveEdit = async (workspaceId: string) => {
		const parsed = updateWorkspaceSchema.safeParse({ name: draftName });
		if (!parsed.success) {
			setEditError(
				parsed.error.issues[0]?.message ?? "Please enter a valid title.",
			);
			return;
		}
		try {
			await updateMutation.mutateAsync({
				workspaceId,
				input: parsed.data,
			});
			cancelEdit();
		} catch (error) {
			setEditError(
				error instanceof ApiError
					? error.message
					: "Unable to rename workspace.",
			);
		}
	};

	const confirmDelete = async () => {
		if (!deletingWorkspace) return;
		await deleteMutation.mutateAsync(deletingWorkspace.id);
		setDeletingWorkspace(null);
	};

	if (isLoading) {
		return (
			<div className="flex flex-col gap-3">
				<Skeleton className="h-[4.75rem] w-full rounded-2xl" />
				<Skeleton className="h-[4.75rem] w-full rounded-2xl" />
			</div>
		);
	}

	if (workspaces.length === 0) {
		return (
			<div className="rounded-2xl border border-border bg-card px-6 py-10 text-center">
				<p className="type-body-sm text-muted-foreground">
					No workspaces found.
				</p>
			</div>
		);
	}

	return (
		<>
			<div className="flex flex-col gap-3">
				{workspaces.map((ws) => {
					const isEditing = editingId === ws.id;
					const isActive = ws.id === activeWorkspaceId;

					return (
						<div
							key={ws.id}
							className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-card px-5 py-4 shadow-xs transition-colors"
						>
							<div className="flex min-w-0 flex-1 items-center gap-4">
								<div
									className={cn(
										"flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary text-base font-semibold text-primary-foreground",
										isActive &&
											"ring-2 ring-primary/25 ring-offset-2 ring-offset-card",
									)}
								>
									{getWorkspaceInitials(ws.name)}
								</div>

								{isEditing ? (
									<div className="flex min-w-0 flex-1 flex-col gap-1.5">
										<div className="flex flex-wrap items-center gap-2">
											<Input
												value={draftName}
												onChange={(e) => {
													setDraftName(e.target.value);
													if (editError) setEditError(null);
												}}
												onKeyDown={(e) => {
													if (e.key === "Enter") {
														e.preventDefault();
														void saveEdit(ws.id);
													} else if (e.key === "Escape") {
														cancelEdit();
													}
												}}
												aria-label="Workspace title"
												aria-invalid={Boolean(editError)}
												className="max-w-xs"
												autoFocus
											/>
											<Button
												type="button"
												size="sm"
												onClick={() => void saveEdit(ws.id)}
												disabled={updateMutation.isPending}
											>
												{updateMutation.isPending ? "Saving..." : "Save"}
											</Button>
											<Button
												type="button"
												size="sm"
												variant="outline"
												onClick={cancelEdit}
												disabled={updateMutation.isPending}
											>
												Cancel
											</Button>
										</div>
										{editError ? (
											<p className="text-xs text-destructive">{editError}</p>
										) : null}
									</div>
								) : (
									<div className="flex min-w-0 flex-1 flex-col items-start gap-1">
										<p className="w-full truncate type-body font-medium text-foreground">
											{ws.name}
										</p>
										<RoleBadge role={ws.role} />
									</div>
								)}
							</div>

							<div className="flex shrink-0 items-center gap-2">
								{ws.permissions.canEdit && !isEditing ? (
									<Button
										type="button"
										variant="ghost"
										size="icon"
										aria-label={`Edit ${ws.name}`}
										onClick={() => startEdit(ws)}
										className="size-10 rounded-xl text-primary hover:text-primary"
									>
										<EditIcon />
									</Button>
								) : null}
								{ws.permissions.canDelete ? (
									<Button
										type="button"
										variant="ghost"
										size="icon"
										aria-label={`Delete ${ws.name}`}
										onClick={() => setDeletingWorkspace(ws)}
										className="size-10 rounded-xl text-destructive hover:bg-destructive/10 hover:text-destructive"
									>
										<TrashIcon />
									</Button>
								) : null}
							</div>
						</div>
					);
				})}
			</div>

			<AlertDialog
				open={Boolean(deletingWorkspace)}
				onOpenChange={(open) => {
					if (!open) setDeletingWorkspace(null);
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Delete workspace?</AlertDialogTitle>
						<AlertDialogDescription>
							Are you sure you want to delete{" "}
							<span className="font-medium text-foreground">
								{deletingWorkspace?.name}
							</span>
							? Members will lose access to this workspace.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={deleteMutation.isPending}>
							Cancel
						</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							onClick={() => void confirmDelete()}
							disabled={deleteMutation.isPending}
						>
							{deleteMutation.isPending ? "Deleting..." : "Delete"}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
