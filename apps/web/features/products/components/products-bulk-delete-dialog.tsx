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
import { toProductApiError } from "../errors";
import { productKeys, useBulkDeleteProductsMutation } from "../hooks";

interface ProductsBulkDeleteDialogProps {
	workspaceId: string;
	productIds: string[];
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onDeleted: (deletedCount: number) => void;
}

export function ProductsBulkDeleteDialog({
	workspaceId,
	productIds,
	open,
	onOpenChange,
	onDeleted,
}: ProductsBulkDeleteDialogProps) {
	const queryClient = useQueryClient();
	const bulkDeleteMutation = useBulkDeleteProductsMutation(workspaceId);
	const count = productIds.length;

	const handleConfirm = async () => {
		if (count === 0) return;
		try {
			const result = await bulkDeleteMutation.mutateAsync({ productIds });
			toast.add({
				title: `${result.deletedCount} ${result.deletedCount === 1 ? "product" : "products"} deleted`,
				type: "success",
			});
			onOpenChange(false);
			onDeleted(result.deletedCount);
		} catch (error) {
			const mapped = toProductApiError(error);
			if (mapped.kind === "not_found") {
				void queryClient.invalidateQueries({
					queryKey: productKeys.all(workspaceId),
				});
				toast.add({
					title: "The selected products were already deleted.",
					type: "info",
				});
				onOpenChange(false);
				onDeleted(0);
				return;
			}
			toast.add({
				title: mapped.userMessage,
				type: "error",
			});
		}
	};

	return (
		<AlertDialog
			open={open}
			onOpenChange={(nextOpen) => {
				if (bulkDeleteMutation.isPending) return;
				onOpenChange(nextOpen);
			}}
		>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>
						Delete {count} {count === 1 ? "product" : "products"}?
					</AlertDialogTitle>
					<AlertDialogDescription>
						The selected {count === 1 ? "product" : "products"} and{" "}
						{count === 1 ? "its" : "their"} variants will be removed from your
						active catalog list.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel disabled={bulkDeleteMutation.isPending}>
						Cancel
					</AlertDialogCancel>
					<AlertDialogAction
						variant="destructive"
						disabled={bulkDeleteMutation.isPending}
						onClick={handleConfirm}
					>
						{bulkDeleteMutation.isPending ? (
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
