"use client";

import { IconLoader2 } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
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
import { toast } from "@workspace/ui/components/toast";
import { toInventoryApiError } from "../errors";
import { inventoryKeys, useBulkDeleteInventoryMutation } from "../hooks";

interface InventoryDeleteDialogProps {
	workspaceId: string;
	variantIds: string[];
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onDeleted: () => void;
}

export function InventoryDeleteDialog({
	workspaceId,
	variantIds,
	open,
	onOpenChange,
	onDeleted,
}: InventoryDeleteDialogProps) {
	const queryClient = useQueryClient();
	const deleteMutation = useBulkDeleteInventoryMutation(workspaceId);
	const count = variantIds.length;

	const handleConfirm = async () => {
		if (variantIds.length === 0) return;
		try {
			await deleteMutation.mutateAsync({ ids: variantIds });
			toast.add({
				title: count === 1 ? "Variant deleted" : "Variants deleted",
				type: "success",
			});
			onOpenChange(false);
			onDeleted();
		} catch (error) {
			const mapped = toInventoryApiError(error);
			if (mapped.kind === "not_found") {
				void queryClient.invalidateQueries({
					queryKey: inventoryKeys.all(workspaceId),
				});
				toast.add({
					title: "These variants were already deleted.",
					type: "info",
				});
				onOpenChange(false);
				onDeleted();
				return;
			}
			toast.add({ title: mapped.userMessage, type: "error" });
		}
	};

	return (
		<AlertDialog
			open={open}
			onOpenChange={(nextOpen) => {
				if (deleteMutation.isPending) return;
				onOpenChange(nextOpen);
			}}
		>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>
						Delete {count} variant{count === 1 ? "" : "s"}?
					</AlertDialogTitle>
					<AlertDialogDescription>
						They will be removed from your inventory list and product catalog.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel disabled={deleteMutation.isPending}>
						Cancel
					</AlertDialogCancel>
					<AlertDialogAction
						variant="destructive"
						disabled={deleteMutation.isPending}
						onClick={handleConfirm}
					>
						{deleteMutation.isPending ? (
							<>
								<IconLoader2 className="size-4 animate-spin" />
								Deleting…
							</>
						) : (
							"Delete"
						)}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
