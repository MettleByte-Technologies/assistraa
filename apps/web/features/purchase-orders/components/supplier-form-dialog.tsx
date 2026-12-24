"use client";

import { IconLoader2 } from "@tabler/icons-react";
import {
	formatCostCentsForInput,
	formatCostInputOnBlur,
	type PoCountryCode,
	type PoCurrency,
	type PoDeliveryType,
	type PoPaymentMethod,
	type PoPaymentTerm,
	parseCostInput,
	poDeliveryTypeValues,
	poPaymentMethodValues,
	poPaymentTermValues,
	type SupplierDto,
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
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@workspace/ui/components/select";
import { Switch } from "@workspace/ui/components/switch";
import { Textarea } from "@workspace/ui/components/textarea";
import { toast } from "@workspace/ui/components/toast";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { HttpUrlInput, stripHttpScheme } from "@/components/http-url-input";
import { useWarehousesQuery } from "@/features/warehouses/hooks";
import { handleLiveMoneyChange } from "@/lib/money-input";
import { getPoErrorMessage } from "../errors";
import { useCreateSupplierMutation, useUpdateSupplierMutation } from "../hooks";
import {
	PO_COUNTRY_LABELS,
	PO_CURRENCY_LABELS,
	PO_DELIVERY_TYPE_LABELS,
	PO_PAYMENT_METHOD_LABELS,
	PO_PAYMENT_TERM_LABELS,
} from "../labels";

interface SupplierFormValues {
	name: string;
	code: string;
	email: string;
	taxId: string;
	phone: string;
	website: string;
	city: string;
	zipCode: string;
	country: PoCountryCode;
	state: string;
	fullAddress: string;
	currency: PoCurrency;
	paymentTerms: PoPaymentTerm | "";
	defaultPaymentMethod: PoPaymentMethod | "";
	leadTimeDays: string;
	minOrderAmount: string;
	preferredDeliveryType: PoDeliveryType | "";
	defaultWarehouseId: string;
	internalNotes: string;
	isActive: boolean;
}

const EMPTY_VALUES: SupplierFormValues = {
	name: "",
	code: "",
	email: "",
	taxId: "",
	phone: "",
	website: "",
	city: "",
	zipCode: "",
	country: "US",
	state: "",
	fullAddress: "",
	currency: "USD",
	paymentTerms: "",
	defaultPaymentMethod: "",
	leadTimeDays: "",
	minOrderAmount: "",
	preferredDeliveryType: "",
	defaultWarehouseId: "",
	internalNotes: "",
	isActive: true,
};

function toFormValues(s: SupplierDto): SupplierFormValues {
	return {
		name: s.name,
		code: s.code,
		email: s.email,
		taxId: s.taxId ?? "",
		phone: s.phone,
		website: s.website ? stripHttpScheme(s.website) : "",
		city: s.city ?? "",
		zipCode: s.zipCode ?? "",
		country: s.country,
		state: s.state ?? "",
		fullAddress: s.fullAddress ?? "",
		currency: s.currency,
		paymentTerms: s.paymentTerms ?? "",
		defaultPaymentMethod: s.defaultPaymentMethod ?? "",
		leadTimeDays: s.leadTimeDays !== null ? String(s.leadTimeDays) : "",
		minOrderAmount:
			s.minOrderAmountCents !== null
				? formatCostCentsForInput(s.minOrderAmountCents)
				: "",
		preferredDeliveryType: s.preferredDeliveryType ?? "",
		defaultWarehouseId: s.defaultWarehouseId ?? "",
		internalNotes: s.internalNotes ?? "",
		isActive: s.isActive,
	};
}

interface SupplierFormDialogProps {
	open: boolean;
	workspaceId: string;
	supplier: SupplierDto | null;
	onOpenChange: (open: boolean) => void;
}

function SectionDivider({ title }: { title: string }) {
	return (
		<div className="flex items-center gap-3">
			<h3 className="shrink-0 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
				{title}
			</h3>
			<div className="h-px flex-1 bg-border" />
		</div>
	);
}

export function SupplierFormDialog({
	open,
	workspaceId,
	supplier,
	onOpenChange,
}: SupplierFormDialogProps) {
	const isEdit = Boolean(supplier);
	const createMutation = useCreateSupplierMutation(workspaceId);
	const updateMutation = useUpdateSupplierMutation(workspaceId);
	const isPending = createMutation.isPending || updateMutation.isPending;

	const { data: warehousesData } = useWarehousesQuery(workspaceId, {
		page: 1,
		pageSize: 100,
		status: "ACTIVE",
		sortBy: "name",
		sortOrder: "asc",
	});
	const warehouses = warehousesData?.items ?? [];

	const form = useForm<SupplierFormValues>({
		defaultValues: EMPTY_VALUES,
	});

	useEffect(() => {
		if (open) {
			form.reset(supplier ? toFormValues(supplier) : EMPTY_VALUES);
		}
	}, [open, supplier, form]);

	const onSubmit = form.handleSubmit(async (values) => {
		let minOrderAmountCents: number | null = null;
		if (values.minOrderAmount.trim().length > 0) {
			try {
				minOrderAmountCents = parseCostInput(values.minOrderAmount);
			} catch {
				form.setError("minOrderAmount", {
					message: "Enter a valid dollar amount (e.g. 250.00)",
				});
				return;
			}
		}

		const leadTimeDays =
			values.leadTimeDays.trim().length > 0
				? Number.parseInt(values.leadTimeDays, 10)
				: null;

		const normalizedWebsite = values.website.trim()
			? `https://${stripHttpScheme(values.website.trim())}`
			: null;

		try {
			if (isEdit && supplier) {
				await updateMutation.mutateAsync({
					id: supplier.id,
					input: {
						name: values.name,
						code: values.code,
						email: values.email,
						taxId: values.taxId || null,
						phone: values.phone,
						website: normalizedWebsite,
						city: values.city || null,
						zipCode: values.zipCode || null,
						country: values.country,
						state: values.state || null,
						fullAddress: values.fullAddress || null,
						currency: values.currency,
						paymentTerms: values.paymentTerms || null,
						defaultPaymentMethod: values.defaultPaymentMethod || null,
						leadTimeDays: Number.isNaN(leadTimeDays) ? null : leadTimeDays,
						minOrderAmountCents,
						preferredDeliveryType: values.preferredDeliveryType || null,
						defaultWarehouseId: values.defaultWarehouseId || null,
						internalNotes: values.internalNotes || null,
						isActive: values.isActive,
					},
				});
				toast.add({ title: "Supplier updated", type: "success" });
			} else {
				await createMutation.mutateAsync({
					name: values.name,
					code: values.code,
					email: values.email,
					taxId: values.taxId || undefined,
					phone: values.phone,
					website: normalizedWebsite ?? undefined,
					city: values.city || undefined,
					zipCode: values.zipCode || undefined,
					country: values.country,
					state: values.state || undefined,
					fullAddress: values.fullAddress || undefined,
					currency: values.currency,
					paymentTerms: values.paymentTerms || undefined,
					defaultPaymentMethod: values.defaultPaymentMethod || undefined,
					leadTimeDays:
						leadTimeDays !== null && !Number.isNaN(leadTimeDays)
							? leadTimeDays
							: undefined,
					minOrderAmountCents: minOrderAmountCents ?? undefined,
					preferredDeliveryType: values.preferredDeliveryType || undefined,
					defaultWarehouseId: values.defaultWarehouseId || undefined,
					internalNotes: values.internalNotes || undefined,
					isActive: values.isActive,
				});
				toast.add({ title: "Supplier created", type: "success" });
			}
			onOpenChange(false);
		} catch (error) {
			toast.add({ title: getPoErrorMessage(error), type: "error" });
		}
	});

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="flex max-h-[90vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
				<DialogHeader className="shrink-0 border-b border-border px-6 py-4">
					<DialogTitle className="text-lg font-semibold tracking-tight text-foreground">
						{isEdit ? "Edit Supplier" : "Add New Supplier"}
					</DialogTitle>
					<DialogDescription className="text-sm text-muted-foreground">
						Create a supplier profile to use across purchase orders.
					</DialogDescription>
				</DialogHeader>

				<form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
					<div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
						{/* 2.1 Supplier Information */}
						<div className="space-y-4">
							<SectionDivider title="Supplier Information" />
							<div className="grid gap-4 sm:grid-cols-2">
								<Field>
									<FieldLabel>Supplier Name *</FieldLabel>
									<Input
										{...form.register("name", { required: "Required" })}
										placeholder="e.g. Acme Supply Co."
									/>
								</Field>
								<Field>
									<FieldLabel>Supplier Code *</FieldLabel>
									<Input
										{...form.register("code", { required: "Required" })}
										placeholder="e.g. ACME-01"
									/>
								</Field>
								<Field>
									<FieldLabel>Email *</FieldLabel>
									<Input
										type="email"
										{...form.register("email", { required: "Required" })}
										placeholder="orders@supplier.com"
									/>
								</Field>
								<Field>
									<FieldLabel>Tax ID / GST Number</FieldLabel>
									<Input
										{...form.register("taxId")}
										placeholder="e.g. 12-3456789"
									/>
								</Field>
								<Field>
									<FieldLabel>Phone Number *</FieldLabel>
									<Input
										{...form.register("phone", { required: "Required" })}
										placeholder="+ 1 415 636 5123"
									/>
								</Field>
								<Field>
									<FieldLabel>Website</FieldLabel>
									<Controller
										control={form.control}
										name="website"
										render={({ field }) => (
											<HttpUrlInput
												value={field.value}
												onValueChange={field.onChange}
												placeholder="supplier.com"
											/>
										)}
									/>
								</Field>
							</div>
						</div>

						{/* 2.2 Address Information */}
						<div className="space-y-4">
							<SectionDivider title="Address Information" />
							<div className="grid gap-4 sm:grid-cols-2">
								<Field>
									<FieldLabel>City</FieldLabel>
									<Input
										{...form.register("city")}
										placeholder="e.g. San Francisco"
									/>
								</Field>
								<Field>
									<FieldLabel>Zip / Postal Code</FieldLabel>
									<Input
										{...form.register("zipCode")}
										placeholder="e.g. 94105"
									/>
								</Field>
								<Field>
									<FieldLabel>Country *</FieldLabel>
									<Controller
										control={form.control}
										name="country"
										render={({ field }) => (
											<Select
												value={field.value}
												onValueChange={(v) =>
													field.onChange(v as PoCountryCode)
												}
											>
												<SelectTrigger>
													<SelectValue placeholder="Select country">
														{PO_COUNTRY_LABELS[field.value]}
													</SelectValue>
												</SelectTrigger>
												<SelectContent>
													<SelectItem value="US">
														{PO_COUNTRY_LABELS.US}
													</SelectItem>
												</SelectContent>
											</Select>
										)}
									/>
								</Field>
								<Field>
									<FieldLabel>State / Province</FieldLabel>
									<Input
										{...form.register("state")}
										placeholder="e.g. California"
									/>
								</Field>
							</div>
							<Field>
								<FieldLabel>Full Address</FieldLabel>
								<Textarea
									rows={2}
									{...form.register("fullAddress")}
									placeholder="Street address, suite, building..."
								/>
							</Field>
						</div>

						{/* 2.3 Payment & Business Details */}
						<div className="space-y-4">
							<SectionDivider title="Payment & Business Details" />
							<div className="grid gap-4 sm:grid-cols-2">
								<Field>
									<FieldLabel>Currency *</FieldLabel>
									<Controller
										control={form.control}
										name="currency"
										render={({ field }) => (
											<Select
												value={field.value}
												onValueChange={(v) => field.onChange(v as PoCurrency)}
											>
												<SelectTrigger>
													<SelectValue placeholder="Select currency">
														{PO_CURRENCY_LABELS[field.value]}
													</SelectValue>
												</SelectTrigger>
												<SelectContent>
													<SelectItem value="USD">
														{PO_CURRENCY_LABELS.USD}
													</SelectItem>
												</SelectContent>
											</Select>
										)}
									/>
								</Field>
								<Field>
									<FieldLabel>Payment Terms</FieldLabel>
									<Controller
										control={form.control}
										name="paymentTerms"
										render={({ field }) => (
											<Select
												value={field.value || null}
												onValueChange={(v) => field.onChange(v ?? "")}
											>
												<SelectTrigger>
													<SelectValue placeholder="Select payment terms">
														{field.value
															? PO_PAYMENT_TERM_LABELS[field.value]
															: undefined}
													</SelectValue>
												</SelectTrigger>
												<SelectContent>
													<SelectItem value="">None</SelectItem>
													{poPaymentTermValues.map((term) => (
														<SelectItem key={term} value={term}>
															{PO_PAYMENT_TERM_LABELS[term]}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										)}
									/>
								</Field>
								<Field>
									<FieldLabel>Default Payment Method</FieldLabel>
									<Controller
										control={form.control}
										name="defaultPaymentMethod"
										render={({ field }) => (
											<Select
												value={field.value || null}
												onValueChange={(v) => field.onChange(v ?? "")}
											>
												<SelectTrigger>
													<SelectValue placeholder="Select method">
														{field.value
															? PO_PAYMENT_METHOD_LABELS[field.value]
															: undefined}
													</SelectValue>
												</SelectTrigger>
												<SelectContent>
													<SelectItem value="">None</SelectItem>
													{poPaymentMethodValues.map((method) => (
														<SelectItem key={method} value={method}>
															{PO_PAYMENT_METHOD_LABELS[method]}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										)}
									/>
								</Field>
								<Field>
									<FieldLabel>Lead Time (Days)</FieldLabel>
									<Input
										type="number"
										min={0}
										{...form.register("leadTimeDays")}
										placeholder="14"
									/>
								</Field>
								<Field>
									<FieldLabel>Minimum Order Amount (USD)</FieldLabel>
									<Input
										{...form.register("minOrderAmount", {
											onChange: (e) => {
												handleLiveMoneyChange(e, (formatted) => {
													form.setValue("minOrderAmount", formatted);
												});
											},
											onBlur: (e) => {
												const formatted = formatCostInputOnBlur(e.target.value);
												if (formatted !== null) {
													form.setValue("minOrderAmount", formatted);
												}
											},
										})}
										placeholder="0.00"
									/>
								</Field>
							</div>
						</div>

						{/* 2.4 Shipping & Warehouse */}
						<div className="space-y-4">
							<SectionDivider title="Shipping & Warehouse" />
							<div className="grid gap-4 sm:grid-cols-2">
								<Field>
									<FieldLabel>Preferred Delivery Type</FieldLabel>
									<Controller
										control={form.control}
										name="preferredDeliveryType"
										render={({ field }) => (
											<Select
												value={field.value || null}
												onValueChange={(v) => field.onChange(v ?? "")}
											>
												<SelectTrigger>
													<SelectValue placeholder="Select delivery type">
														{field.value
															? PO_DELIVERY_TYPE_LABELS[field.value]
															: undefined}
													</SelectValue>
												</SelectTrigger>
												<SelectContent>
													<SelectItem value="">None</SelectItem>
													{poDeliveryTypeValues.map((type) => (
														<SelectItem key={type} value={type}>
															{PO_DELIVERY_TYPE_LABELS[type]}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										)}
									/>
								</Field>
								<Field>
									<FieldLabel>Default Warehouse</FieldLabel>
									<Controller
										control={form.control}
										name="defaultWarehouseId"
										render={({ field }) => {
											const selectedWh = warehouses.find(
												(w) => w.id === field.value,
											);
											return (
												<Select
													value={field.value || null}
													onValueChange={(v) => field.onChange(v ?? "")}
												>
													<SelectTrigger>
														<SelectValue placeholder="Select warehouse">
															{selectedWh?.name}
														</SelectValue>
													</SelectTrigger>
													<SelectContent>
														<SelectItem value="">None</SelectItem>
														{warehouses.map((w) => (
															<SelectItem key={w.id} value={w.id}>
																{w.name}
															</SelectItem>
														))}
													</SelectContent>
												</Select>
											);
										}}
									/>
								</Field>
							</div>
						</div>

						{/* 2.5 Additional Information */}
						<div className="space-y-4">
							<SectionDivider title="Additional Information" />
							<Field>
								<FieldLabel>Internal Notes</FieldLabel>
								<Textarea
									rows={2}
									{...form.register("internalNotes")}
									placeholder="Instructions (visible only to your team)"
								/>
							</Field>
							<div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
								<div>
									<p className="text-sm font-medium text-foreground">Active</p>
									<p className="text-xs text-muted-foreground">
										Available when creating new purchase orders
									</p>
								</div>
								<Controller
									control={form.control}
									name="isActive"
									render={({ field }) => (
										<Switch
											checked={field.value}
											onCheckedChange={field.onChange}
										/>
									)}
								/>
							</div>
						</div>
					</div>

					<DialogFooter className="shrink-0 border-t border-border px-6 py-4">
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
							{isEdit ? "Save Changes" : "Create Supplier"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
