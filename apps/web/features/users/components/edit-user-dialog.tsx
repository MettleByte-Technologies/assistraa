"use client";

import type { Role } from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@workspace/ui/components/dialog";
import { Field, FieldGroup, FieldLabel } from "@workspace/ui/components/field";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@workspace/ui/components/select";
import { useEffect, useState } from "react";
import type { OrgUserItem, UserWorkspaceRef } from "@/features/users/api";
import { useUpdateOrgUserMutation } from "@/features/users/hooks";
import { ROLE_LABELS } from "@/features/workspaces/labels";
import { ApiError } from "@/lib/axios";
import { WorkspaceMultiSelect } from "./workspace-multi-select";

interface EditUserDialogProps {
	user: OrgUserItem | null;
	onClose: () => void;
	invitableRoles: Role[];
	editableWorkspaces: UserWorkspaceRef[];
}

export function EditUserDialog({
	user,
	onClose,
	invitableRoles,
	editableWorkspaces,
}: EditUserDialogProps) {
	const [role, setRole] = useState<Role>("USER");
	const [workspaceIds, setWorkspaceIds] = useState<string[]>([]);
	const [submitError, setSubmitError] = useState<string | null>(null);
	const updateMutation = useUpdateOrgUserMutation();

	useEffect(() => {
		if (!user) return;
		const editableIds = new Set(editableWorkspaces.map((ws) => ws.id));
		setRole(user.role);
		setWorkspaceIds(
			user.workspaces.filter((ws) => editableIds.has(ws.id)).map((ws) => ws.id),
		);
		setSubmitError(null);
	}, [user, editableWorkspaces]);

	if (!user) return null;

	const roleOptions = invitableRoles.includes(user.role)
		? invitableRoles
		: [user.role, ...invitableRoles];

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		setSubmitError(null);
		try {
			await updateMutation.mutateAsync({
				userId: user.id,
				input: {
					...(user.permissions.canEditRole ? { role } : {}),
					...(user.permissions.canEditWorkspaces ? { workspaceIds } : {}),
				},
			});
			onClose();
		} catch (error) {
			setSubmitError(
				error instanceof ApiError
					? error.message
					: "Unable to update user. Please try again.",
			);
		}
	};

	return (
		<Dialog
			open={Boolean(user)}
			onOpenChange={(nextOpen) => {
				if (!nextOpen) onClose();
			}}
		>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Edit User</DialogTitle>
					<DialogDescription>
						Update role and workspace access for {user.name} ({user.email}).
					</DialogDescription>
				</DialogHeader>
				<form onSubmit={handleSubmit} className="flex flex-col gap-5">
					<FieldGroup>
						<Field>
							<FieldLabel htmlFor="edit-user-role">Role</FieldLabel>
							<Select
								value={role}
								disabled={!user.permissions.canEditRole}
								onValueChange={(val) => {
									if (val) setRole(val as Role);
								}}
							>
								<SelectTrigger id="edit-user-role" className="w-full">
									<SelectValue>{ROLE_LABELS[role]}</SelectValue>
								</SelectTrigger>
								<SelectContent>
									{roleOptions.map((option) => (
										<SelectItem key={option} value={option}>
											{ROLE_LABELS[option]}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>

						<Field>
							<FieldLabel htmlFor="edit-user-workspaces">Workspaces</FieldLabel>
							<WorkspaceMultiSelect
								id="edit-user-workspaces"
								workspaces={editableWorkspaces}
								value={workspaceIds}
								onChange={setWorkspaceIds}
								disabled={!user.permissions.canEditWorkspaces}
								placeholder="Select workspaces"
							/>
						</Field>
					</FieldGroup>

					{submitError ? (
						<p className="text-sm text-destructive">{submitError}</p>
					) : null}

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={onClose}
							disabled={updateMutation.isPending}
						>
							Cancel
						</Button>
						<Button type="submit" disabled={updateMutation.isPending}>
							{updateMutation.isPending ? "Saving..." : "Save changes"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
