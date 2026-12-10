"use client";

import { AddIcon } from "@assistra/icons";
import { zodResolver } from "@hookform/resolvers/zod";
import {
	type CreateWorkspaceInput,
	createWorkspaceSchema,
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
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useCreateWorkspaceMutation } from "@/features/workspaces/hooks";
import { ApiError } from "@/lib/axios";

export function CreateWorkspaceDialog() {
	const [open, setOpen] = useState(false);
	const createMutation = useCreateWorkspaceMutation();

	const form = useForm<CreateWorkspaceInput>({
		resolver: zodResolver(createWorkspaceSchema),
		defaultValues: { name: "" },
	});

	const handleOpenChange = (nextOpen: boolean) => {
		setOpen(nextOpen);
		if (!nextOpen) {
			form.reset({ name: "" });
			createMutation.reset();
		}
	};

	const onSubmit = async (values: CreateWorkspaceInput) => {
		try {
			await createMutation.mutateAsync(values);
			handleOpenChange(false);
		} catch (error) {
			const message =
				error instanceof ApiError
					? error.message
					: "Unable to create workspace. Please try again.";
			form.setError("name", { message });
		}
	};

	const nameError = form.formState.errors.name;

	return (
		<Dialog open={open} onOpenChange={handleOpenChange}>
			<DialogTrigger
				render={
					<Button type="button" className="rounded-full px-5">
						<AddIcon data-icon="inline-start" />
						Add workspace
					</Button>
				}
			/>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>Create workspace</DialogTitle>
					<DialogDescription>
						Add a new workspace for your organization.
					</DialogDescription>
				</DialogHeader>
				<form
					onSubmit={form.handleSubmit(onSubmit)}
					className="flex flex-col gap-6"
					noValidate
				>
					<FieldGroup>
						<Field data-invalid={Boolean(nameError)}>
							<FieldLabel htmlFor="workspace-title">Workspace title</FieldLabel>
							<Input
								id="workspace-title"
								placeholder="e.g. Growth Team"
								aria-invalid={Boolean(nameError)}
								{...form.register("name")}
							/>
							{nameError ? <FieldError>{nameError.message}</FieldError> : null}
						</Field>
					</FieldGroup>
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => handleOpenChange(false)}
							disabled={createMutation.isPending}
						>
							Cancel
						</Button>
						<Button type="submit" disabled={createMutation.isPending}>
							{createMutation.isPending ? "Creating..." : "Create"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
