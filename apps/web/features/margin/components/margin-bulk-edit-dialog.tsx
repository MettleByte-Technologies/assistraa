"use client";

import { IconLoader2 } from "@tabler/icons-react";
import {
	bulkUpdateMarginSchema,
	formatCostInputOnBlur,
	parseCostInput,
} from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@workspace/ui/components/dialog";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
	InputGroupText,
} from "@workspace/ui/components/input-group";
import { Label } from "@workspace/ui/components/label";
import { toast } from "@workspace/ui/components/toast";
import { useEffect, useState } from "react";
import { LookupSelect } from "@/features/catalog/components/lookup-select";
import { handleLiveMoneyChange } from "@/lib/money-input";
import { toMarginApiError } from "../errors";
import { useBulkUpdateMarginMutation } from "../hooks";

interface MarginBulkEditDialogProps {
	workspaceId: string;
	variantIds: string[];
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onUpdated: () => void;
}

export function MarginBulkEditDialog({
	workspaceId,
	variantIds,
	open,
	onOpenChange,
	onUpdated,
}: MarginBulkEditDialogProps) {
	const mutation = useBulkUpdateMarginMutation(workspaceId);
	const [sellingPrice, setSellingPrice] = useState("");
	const [brandId, setBrandId] = useState("");
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		if (open) {
			setSellingPrice("");
			setBrandId("");
			setError(null);
		}
	}, [open]);

	const handleSubmit = async () => {
		let cents: number | undefined;
		if (sellingPrice.trim()) {
			try {
				cents = parseCostInput(sellingPrice);
			} catch {
				setError("Enter a valid selling price.");
				return;
			}
		}

		const parsed = bulkUpdateMarginSchema.safeParse({
			ids: variantIds,
			...(cents !== undefined ? { sellingPrice: cents } : {}),
			...(brandId ? { brandId } : {}),
		});
		if (!parsed.success) {
			setError("Enter a selling price or choose a brand.");
			return;
		}

		try {
			const result = await mutation.mutateAsync(parsed.data);
			toast.add({
				title: "Margin updated",
				description: `${result.updatedVariants} variant(s) updated.`,
				type: "success",
			});
			onOpenChange(false);
			onUpdated();
		} catch (err) {
			toast.add({ title: toMarginApiError(err).userMessage, type: "error" });
		}
	};

	const count = variantIds.length;

	return (
		<Dialog
			open={open}
			onOpenChange={(nextOpen) => {
				if (mutation.isPending) return;
				onOpenChange(nextOpen);
			}}
		>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>
						Edit {count} variant{count === 1 ? "" : "s"}
					</DialogTitle>
					<DialogDescription>
						Set a selling price, a brand, or both. Empty fields are left
						unchanged.
					</DialogDescription>
				</DialogHeader>

				<div className="flex flex-col gap-4">
					<div className="flex flex-col gap-1.5">
						<Label htmlFor="margin-bulk-selling-price">Selling Price</Label>
						<InputGroup>
							<InputGroupAddon align="inline-start">
								<InputGroupText>$</InputGroupText>
							</InputGroupAddon>
							<InputGroupInput
								id="margin-bulk-selling-price"
								inputMode="decimal"
								value={sellingPrice}
								onChange={(e) => {
									handleLiveMoneyChange(e, (formatted) => {
										setSellingPrice(formatted);
										setError(null);
									});
								}}
								onBlur={() => {
									const formatted = formatCostInputOnBlur(sellingPrice);
									if (formatted !== null) {
										setSellingPrice(formatted);
									}
								}}
								placeholder="Leave empty to keep"
							/>
						</InputGroup>
					</div>

					<div className="flex flex-col gap-1.5">
						<Label>Brand</Label>
						<LookupSelect
							workspaceId={workspaceId}
							kind="brand"
							value={brandId}
							placeholder="Leave empty to keep"
							onChange={(id) => {
								setBrandId(id);
								setError(null);
							}}
						/>
					</div>

					{error ? <p className="text-xs text-destructive">{error}</p> : null}
				</div>

				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						disabled={mutation.isPending}
						onClick={() => onOpenChange(false)}
					>
						Cancel
					</Button>
					<Button
						type="button"
						disabled={mutation.isPending}
						onClick={() => void handleSubmit()}
					>
						{mutation.isPending ? (
							<>
								<IconLoader2 className="size-4 animate-spin" />
								Saving…
							</>
						) : (
							"Save"
						)}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
