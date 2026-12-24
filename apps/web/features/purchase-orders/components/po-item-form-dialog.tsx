"use client";

import { IconLoader2 } from "@tabler/icons-react";
import {
	formatCostCentsForInput,
	formatCostInputOnBlur,
	type PoItemDto,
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
import { Field, FieldLabel } from "@workspace/ui/components/field";
import { Input } from "@workspace/ui/components/input";
import { toast } from "@workspace/ui/components/toast";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { LookupSelect } from "@/features/catalog/components/lookup-select";
import { handleLiveMoneyChange } from "@/lib/money-input";
import { getPoErrorMessage } from "../errors";
import { useCreatePoItemMutation, useUpdatePoItemMutation } from "../hooks";

interface PoItemFormValues {
	name: string;
	brandId: string;
	sku: string;
	itemCode: string;
	cogs: string;
	msrp: string;
	packSize: string;
}

const EMPTY_VALUES: PoItemFormValues = {
	name: "",
	brandId: "",
	sku: "",
	itemCode: "",
	cogs: "",
	msrp: "",
	packSize: "",
};

interface PoItemFormDialogProps {
	open: boolean;
	workspaceId: string;
	item: PoItemDto | null;
	onOpenChange: (open: boolean) => void;
}

export function PoItemFormDialog({
	open,
	workspaceId,
	item,
	onOpenChange,
}: PoItemFormDialogProps) {
	const isEdit = Boolean(item);
	const createMutation = useCreatePoItemMutation(workspaceId);
	const updateMutation = useUpdatePoItemMutation(workspaceId);
	const isPending = createMutation.isPending || updateMutation.isPending;

	const [brandLabel, setBrandLabel] = useState<string | undefined>(
		item?.brandName,
	);

	const form = useForm<PoItemFormValues>({
		defaultValues: EMPTY_VALUES,
	});

	useEffect(() => {
		if (open) {
			setBrandLabel(item?.brandName);
			form.reset(
				item
					? {
							name: item.name,
							brandId: item.brandId,
							sku: item.sku ?? "",
							itemCode: item.itemCode,
							cogs: formatCostCentsForInput(item.cogsCents),
							msrp:
								item.msrpCents !== null
									? formatCostCentsForInput(item.msrpCents)
									: "",
							packSize: item.packSize !== null ? String(item.packSize) : "",
						}
					: EMPTY_VALUES,
			);
		}
	}, [open, item, form]);

	const onSubmit = form.handleSubmit(async (values) => {
		let cogsCents: number;
		try {
			cogsCents = parseCostInput(values.cogs);
		} catch {
			form.setError("cogs", { message: "Enter a valid COGS amount" });
			return;
		}

		let msrpCents: number | null = null;
		if (values.msrp.trim().length > 0) {
			try {
				msrpCents = parseCostInput(values.msrp);
			} catch {
				form.setError("msrp", { message: "Enter a valid MSRP amount" });
				return;
			}
		}

		const packSize =
			values.packSize.trim().length > 0
				? Number.parseInt(values.packSize, 10)
				: null;

		try {
			if (isEdit && item) {
				await updateMutation.mutateAsync({
					id: item.id,
					input: {
						name: values.name,
						brandId: values.brandId,
						sku: values.sku || null,
						itemCode: values.itemCode,
						cogsCents,
						msrpCents,
						packSize: Number.isNaN(packSize) ? null : packSize,
					},
				});
				toast.add({ title: "PO item updated", type: "success" });
			} else {
				await createMutation.mutateAsync({
					name: values.name,
					brandId: values.brandId,
					sku: values.sku || undefined,
					itemCode: values.itemCode,
					cogsCents,
					msrpCents: msrpCents ?? undefined,
					packSize:
						packSize !== null && !Number.isNaN(packSize) ? packSize : undefined,
				});
				toast.add({ title: "PO item created", type: "success" });
			}
			onOpenChange(false);
		} catch (error) {
			toast.add({ title: getPoErrorMessage(error), type: "error" });
		}
	});

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>{isEdit ? "Edit PO Item" : "Add PO Items"}</DialogTitle>
					<DialogDescription>
						{isEdit
							? "Update item details and default COGS."
							: "Add an item to your purchase order catalog."}
					</DialogDescription>
				</DialogHeader>

				<form onSubmit={onSubmit} className="space-y-4">
					<div className="grid gap-4 sm:grid-cols-2">
						<Field>
							<FieldLabel>Item Name *</FieldLabel>
							<Input
								{...form.register("name", { required: "Required" })}
								placeholder="Item Name"
							/>
						</Field>

						<Field>
							<FieldLabel>Brand *</FieldLabel>
							<Controller
								control={form.control}
								name="brandId"
								rules={{ required: "Required" }}
								render={({ field }) => (
									<LookupSelect
										workspaceId={workspaceId}
										kind="brand"
										value={field.value}
										selectedLabel={brandLabel}
										placeholder="Select brand"
										onChange={(id, selected) => {
											field.onChange(id);
											setBrandLabel(selected?.name);
										}}
									/>
								)}
							/>
						</Field>
					</div>

					<div className="grid gap-4 sm:grid-cols-2">
						<Field>
							<FieldLabel>SKU</FieldLabel>
							<Input {...form.register("sku")} placeholder="sku" />
						</Field>
						<Field>
							<FieldLabel>Item ID *</FieldLabel>
							<Input
								{...form.register("itemCode", { required: "Required" })}
								placeholder="Item id"
							/>
						</Field>
					</div>

					<div className="grid gap-4 sm:grid-cols-3">
						<Field>
							<FieldLabel>COGS *</FieldLabel>
							<Input
								{...form.register("cogs", {
									required: "Required",
									onChange: (e) => {
										handleLiveMoneyChange(e, (formatted) => {
											form.setValue("cogs", formatted);
										});
									},
									onBlur: (e) => {
										const formatted = formatCostInputOnBlur(e.target.value);
										if (formatted !== null) {
											form.setValue("cogs", formatted);
										}
									},
								})}
								placeholder="$00.00"
							/>
						</Field>
						<Field>
							<FieldLabel>MSRP</FieldLabel>
							<Input
								{...form.register("msrp", {
									onChange: (e) => {
										handleLiveMoneyChange(e, (formatted) => {
											form.setValue("msrp", formatted);
										});
									},
									onBlur: (e) => {
										const formatted = formatCostInputOnBlur(e.target.value);
										if (formatted !== null) {
											form.setValue("msrp", formatted);
										}
									},
								})}
								placeholder="$00.00"
							/>
						</Field>
						<Field>
							<FieldLabel>PACK</FieldLabel>
							<Input
								type="number"
								min={1}
								{...form.register("packSize")}
								placeholder="0"
							/>
						</Field>
					</div>

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => onOpenChange(false)}
							disabled={isPending}
						>
							Cancel
						</Button>
						<Button type="submit" disabled={isPending}>
							{isPending ? (
								<IconLoader2 className="mr-1.5 size-4 animate-spin" />
							) : null}
							Save
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
