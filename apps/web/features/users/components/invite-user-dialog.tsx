"use client";

import { AddIcon } from "@assistra/icons";
import { zodResolver } from "@hookform/resolvers/zod";
import {
	type CreateInvitationsInput,
	createInvitationsSchema,
	type Role,
} from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@workspace/ui/components/dialog";
import {
	Field,
	FieldError,
	FieldGroup,
	FieldLabel,
} from "@workspace/ui/components/field";
import { Input } from "@workspace/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@workspace/ui/components/select";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useCurrentUser } from "@/features/auth/hooks";
import type { UserWorkspaceRef } from "@/features/users/api";
import { useCreateInvitationsMutation } from "@/features/workspaces/hooks";
import { ROLE_LABELS } from "@/features/workspaces/labels";
import { ApiError } from "@/lib/axios";
import { WorkspaceMultiSelect } from "./workspace-multi-select";

interface InviteUserDialogProps {
	invitableRoles: Role[];
	workspaces: UserWorkspaceRef[];
	activeWorkspaceId: string | null;
}

export function InviteUserDialog({
	invitableRoles,
	workspaces,
	activeWorkspaceId,
}: InviteUserDialogProps) {
	const [open, setOpen] = useState(false);
	const [submitError, setSubmitError] = useState<string | null>(null);
	const { data: currentUser } = useCurrentUser();
	const inviteMutation = useCreateInvitationsMutation();

	const nonPersonalWorkspaces =
		currentUser?.profile?.accountType === "INDIVIDUAL"
			? workspaces
			: workspaces.filter((ws) => !ws.isPersonal);
	const defaultRole: Role = invitableRoles.includes("USER")
		? "USER"
		: (invitableRoles[0] ?? "USER");
	const defaultWorkspaceIds =
		activeWorkspaceId &&
		nonPersonalWorkspaces.some((ws) => ws.id === activeWorkspaceId)
			? [activeWorkspaceId]
			: [];

	const form = useForm<CreateInvitationsInput>({
		resolver: zodResolver(createInvitationsSchema),
		defaultValues: {
			email: "",
			role: defaultRole,
			workspaceIds: defaultWorkspaceIds,
		},
	});

	const handleOpenChange = (nextOpen: boolean) => {
		setOpen(nextOpen);
		if (nextOpen) {
			setSubmitError(null);
			form.reset({
				email: "",
				role: defaultRole,
				workspaceIds: defaultWorkspaceIds,
			});
			inviteMutation.reset();
		}
	};

	const onSubmit = async (values: CreateInvitationsInput) => {
		setSubmitError(null);
		try {
			await inviteMutation.mutateAsync(values);
			setOpen(false);
		} catch (error) {
			const message =
				error instanceof ApiError
					? error.message
					: "Unable to send invitation. Please try again.";
			setSubmitError(message);
		}
	};

	const emailError = form.formState.errors.email;
	const roleError = form.formState.errors.role;
	const workspacesError = form.formState.errors.workspaceIds;

	return (
		<Dialog open={open} onOpenChange={handleOpenChange}>
			<DialogTrigger
				render={
					<Button
						type="button"
						className="rounded-full px-5"
						disabled={
							invitableRoles.length === 0 || nonPersonalWorkspaces.length === 0
						}
					>
						<AddIcon data-icon="inline-start" />
						Invite User
					</Button>
				}
			/>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Invite User</DialogTitle>
					<DialogDescription>
						Send a workspace invitation with an assigned role.
					</DialogDescription>
				</DialogHeader>
				<form
					onSubmit={form.handleSubmit(onSubmit)}
					className="flex flex-col gap-5"
					noValidate
				>
					<FieldGroup>
						<Field data-invalid={Boolean(emailError)}>
							<FieldLabel htmlFor="invite-email">Email Address</FieldLabel>
							<Input
								id="invite-email"
								type="email"
								placeholder="name@company.com"
								aria-invalid={Boolean(emailError)}
								{...form.register("email")}
							/>
							{emailError ? (
								<FieldError>{emailError.message}</FieldError>
							) : null}
						</Field>

						<Field data-invalid={Boolean(roleError)}>
							<FieldLabel htmlFor="invite-role">Role</FieldLabel>
							<Controller
								control={form.control}
								name="role"
								render={({ field }) => (
									<Select
										value={field.value}
										onValueChange={(val) => {
											if (val) field.onChange(val as Role);
										}}
									>
										<SelectTrigger
											id="invite-role"
											className="w-full"
											aria-invalid={Boolean(roleError)}
										>
											<SelectValue placeholder="Select a role">
												{field.value
													? ROLE_LABELS[field.value]
													: "Select a role"}
											</SelectValue>
										</SelectTrigger>
										<SelectContent>
											{invitableRoles.map((role) => (
												<SelectItem key={role} value={role}>
													{ROLE_LABELS[role]}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								)}
							/>
							{roleError ? <FieldError>{roleError.message}</FieldError> : null}
						</Field>

						<Field data-invalid={Boolean(workspacesError)}>
							<FieldLabel htmlFor="invite-workspaces">Workspaces</FieldLabel>
							<Controller
								control={form.control}
								name="workspaceIds"
								render={({ field }) => (
									<WorkspaceMultiSelect
										id="invite-workspaces"
										workspaces={nonPersonalWorkspaces}
										value={field.value}
										onChange={field.onChange}
										invalid={Boolean(workspacesError)}
										placeholder="Select one or more workspaces"
									/>
								)}
							/>
							{workspacesError ? (
								<FieldError>{workspacesError.message}</FieldError>
							) : null}
						</Field>
					</FieldGroup>

					{submitError ? (
						<p className="text-sm text-destructive">{submitError}</p>
					) : null}

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => setOpen(false)}
							disabled={inviteMutation.isPending}
						>
							Cancel
						</Button>
						<Button type="submit" disabled={inviteMutation.isPending}>
							{inviteMutation.isPending ? "Inviting..." : "Invite"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
