"use client";

import { IconLoader2 } from "@tabler/icons-react";
import {
	COUNTRIES,
	type CountryCode,
	createWarehouseSchema,
	updateWarehouseSchema,
	type WarehouseDto,
	type WarehouseStatus,
} from "@workspace/shared";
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
import { toast } from "@workspace/ui/components/toast";
import { useEffect, useState } from "react";
import {
	Controller,
	type FieldErrors,
	type Resolver,
	useForm,
} from "react-hook-form";
import { toWarehouseApiError } from "../errors";
import {
	useCreateWarehouseMutation,
	useUpdateWarehouseMutation,
	useWarehouseQuery,
} from "../hooks";
import { COUNTRY_LABELS, WAREHOUSE_STATUS_LABELS } from "../labels";

interface WarehouseFormValues {
	name: string;
	s2Code: string;
	email: string;
	phone: string;
	address1: string;
	address2: string;
	address3: string;
	pinCode: string;
	city: string;
	state: string;
	country: CountryCode;
	status: WarehouseStatus;
	contactPerson: string;
}

const EMPTY_VALUES: WarehouseFormValues = {
	name: "",
	s2Code: "",
	email: "",
	phone: "",
	address1: "",
	address2: "",
	address3: "",
	pinCode: "",
	city: "",
	state: "",
	country: "US",
	status: "ACTIVE",
	contactPerson: "",
};

function toFormValues(warehouse: WarehouseDto): WarehouseFormValues {
	return {
		name: warehouse.name,
		s2Code: warehouse.s2Code,
		email: warehouse.email ?? "",
		phone: warehouse.phone ?? "",
		address1: warehouse.address1,
		address2: warehouse.address2 ?? "",
		address3: warehouse.address3 ?? "",
		pinCode: warehouse.pinCode,
		city: warehouse.city,
		state: warehouse.state,
		country: warehouse.country,
		status: warehouse.status,
		contactPerson: warehouse.contactPerson ?? "",
	};
}

function RequiredMark() {
	return (
		<span aria-hidden="true" className="text-destructive">
			{" "}
			*
		</span>
	);
}

function FieldErrorText({ id, message }: { id: string; message?: string }) {
	if (!message) return null;
	return (
		<p id={id} role="alert" className="text-xs text-destructive">
			{message}
		</p>
	);
}

function FormSection({
	title,
	description,
	children,
}: {
	title: string;
	description: string;
	children: React.ReactNode;
}) {
	return (
		<section className="flex flex-col gap-4 py-6 md:flex-row md:gap-8">
			<div className="shrink-0 md:w-44">
				<h3 className="text-sm font-semibold text-foreground">{title}</h3>
				<p className="mt-1 text-xs text-muted-foreground">{description}</p>
			</div>
			<div className="grid flex-1 grid-cols-1 gap-4 md:grid-cols-2">
				{children}
			</div>
		</section>
	);
}

interface WarehouseFormDialogProps {
	workspaceId: string;
	open: boolean;
	warehouse: WarehouseDto | null;
	onOpenChange: (open: boolean) => void;
}

export function WarehouseFormDialog({
	workspaceId,
	open,
	warehouse,
	onOpenChange,
}: WarehouseFormDialogProps) {
	const isEdit = Boolean(warehouse);
	const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

	const detailQuery = useWarehouseQuery(
		open && warehouse ? workspaceId : null,
		open && warehouse ? warehouse.id : null,
	);
	const activeWarehouse = detailQuery.data ?? warehouse;

	const createMutation = useCreateWarehouseMutation(workspaceId);
	const updateMutation = useUpdateWarehouseMutation(workspaceId);
	const isSubmitting = createMutation.isPending || updateMutation.isPending;

	const form = useForm<WarehouseFormValues>({
		resolver: (async (values) => {
			const schema = isEdit ? updateWarehouseSchema : createWarehouseSchema;
			const result = schema.safeParse(values);
			if (result.success) {
				return { values, errors: {} };
			}
			const fieldErrors: FieldErrors<WarehouseFormValues> = {};
			for (const issue of result.error.issues) {
				const field = issue.path[0];
				if (
					typeof field === "string" &&
					field in EMPTY_VALUES &&
					!fieldErrors[field as keyof WarehouseFormValues]
				) {
					fieldErrors[field as keyof WarehouseFormValues] = {
						type: issue.code,
						message: issue.message,
					};
				}
			}
			return { values: {}, errors: fieldErrors };
		}) satisfies Resolver<WarehouseFormValues>,
		defaultValues: activeWarehouse
			? toFormValues(activeWarehouse)
			: EMPTY_VALUES,
		mode: "onSubmit",
		reValidateMode: "onChange",
	});

	const {
		register,
		control,
		handleSubmit,
		reset,
		setError,
		formState: { errors, isDirty },
	} = form;

	useEffect(() => {
		if (open) {
			reset(activeWarehouse ? toFormValues(activeWarehouse) : EMPTY_VALUES);
		}
	}, [open, activeWarehouse, reset]);

	const requestClose = (nextOpen: boolean) => {
		if (nextOpen) {
			onOpenChange(true);
			return;
		}
		if (isSubmitting) return;
		if (isDirty) {
			setConfirmDiscardOpen(true);
			return;
		}
		onOpenChange(false);
	};

	const onSubmit = async (values: WarehouseFormValues) => {
		try {
			if (isEdit && activeWarehouse) {
				const parsed = updateWarehouseSchema.parse(values);
				await updateMutation.mutateAsync({
					id: activeWarehouse.id,
					input: parsed,
				});
				toast.add({
					title: "Warehouse updated",
					type: "success",
				});
			} else {
				const parsed = createWarehouseSchema.parse(values);
				await createMutation.mutateAsync(parsed);
				toast.add({
					title: "Warehouse created",
					type: "success",
				});
			}
			onOpenChange(false);
		} catch (error) {
			const mapped = toWarehouseApiError(error);
			if (mapped.kind === "conflict") {
				setError("name", { message: mapped.userMessage });
				return;
			}
			if (mapped.kind === "validation") {
				for (const [field, msg] of Object.entries(mapped.fieldErrors)) {
					if (msg && field in EMPTY_VALUES) {
						setError(field as keyof WarehouseFormValues, { message: msg });
					}
				}
				return;
			}
			toast.add({
				title: mapped.userMessage,
				type: "error",
			});
		}
	};

	return (
		<>
			<Dialog open={open} onOpenChange={requestClose}>
				<DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
					<DialogHeader className="shrink-0 border-b border-border bg-popover px-6 py-5 pr-12">
						<DialogTitle className="type-h2">
							{isEdit ? "Edit warehouse" : "Add warehouse"}
						</DialogTitle>
						<DialogDescription>
							{isEdit
								? "Update warehouse location and contact details."
								: "Register a new storage location."}
						</DialogDescription>
					</DialogHeader>

					<form
						onSubmit={handleSubmit(onSubmit)}
						noValidate
						className="flex min-h-0 flex-1 flex-col"
					>
						<div className="min-h-0 flex-1 divide-y divide-border overflow-y-auto px-6">
							<FormSection
								title="General"
								description="Name and internal code."
							>
								<Field>
									<FieldLabel htmlFor="wh-name">
										Warehouse name
										<RequiredMark />
									</FieldLabel>
									<Input
										id="wh-name"
										placeholder="Your Warehouse Name"
										aria-invalid={Boolean(errors.name)}
										aria-describedby={errors.name ? "wh-name-err" : undefined}
										{...register("name")}
									/>
									<FieldErrorText
										id="wh-name-err"
										message={errors.name?.message}
									/>
								</Field>

								<Field>
									<FieldLabel htmlFor="wh-s2Code">
										S2 code
										<RequiredMark />
									</FieldLabel>
									<Input
										id="wh-s2Code"
										placeholder="Your S2 Code"
										aria-invalid={Boolean(errors.s2Code)}
										aria-describedby={
											errors.s2Code ? "wh-s2Code-err" : undefined
										}
										{...register("s2Code")}
									/>
									<FieldErrorText
										id="wh-s2Code-err"
										message={errors.s2Code?.message}
									/>
								</Field>

								<Field className="md:col-span-2">
									<FieldLabel htmlFor="wh-status">Status</FieldLabel>
									<Controller
										name="status"
										control={control}
										render={({ field }) => (
											<div className="flex items-center gap-3 pt-1">
												<Switch
													id="wh-status"
													checked={field.value === "ACTIVE"}
													onCheckedChange={(checked) =>
														field.onChange(checked ? "ACTIVE" : "INACTIVE")
													}
													aria-label="Status"
												/>
												<span className="text-sm text-foreground">
													{WAREHOUSE_STATUS_LABELS[field.value]}
												</span>
											</div>
										)}
									/>
									<FieldErrorText
										id="wh-status-err"
										message={errors.status?.message}
									/>
								</Field>
							</FormSection>

							<FormSection title="Contact" description="Who manages this site.">
								<Field className="md:col-span-2">
									<FieldLabel htmlFor="wh-contactPerson">
										Contact person
									</FieldLabel>
									<Input
										id="wh-contactPerson"
										placeholder="contact person"
										aria-invalid={Boolean(errors.contactPerson)}
										aria-describedby={
											errors.contactPerson ? "wh-contactPerson-err" : undefined
										}
										{...register("contactPerson")}
									/>
									<FieldErrorText
										id="wh-contactPerson-err"
										message={errors.contactPerson?.message}
									/>
								</Field>

								<Field>
									<FieldLabel htmlFor="wh-email">Email</FieldLabel>
									<Input
										id="wh-email"
										type="email"
										placeholder="Your Email"
										aria-invalid={Boolean(errors.email)}
										aria-describedby={errors.email ? "wh-email-err" : undefined}
										{...register("email")}
									/>
									<FieldErrorText
										id="wh-email-err"
										message={errors.email?.message}
									/>
								</Field>

								<Field>
									<FieldLabel htmlFor="wh-phone">Phone no</FieldLabel>
									<Input
										id="wh-phone"
										type="text"
										placeholder="Your Phone No"
										aria-invalid={Boolean(errors.phone)}
										aria-describedby={errors.phone ? "wh-phone-err" : undefined}
										{...register("phone")}
									/>
									<FieldErrorText
										id="wh-phone-err"
										message={errors.phone?.message}
									/>
								</Field>
							</FormSection>

							<FormSection
								title="Address"
								description="Used for dispatch and invoices."
							>
								<Field className="md:col-span-2">
									<FieldLabel htmlFor="wh-address1">
										Address 1
										<RequiredMark />
									</FieldLabel>
									<Input
										id="wh-address1"
										placeholder="Your Address 1"
										aria-invalid={Boolean(errors.address1)}
										aria-describedby={
											errors.address1 ? "wh-address1-err" : undefined
										}
										{...register("address1")}
									/>
									<FieldErrorText
										id="wh-address1-err"
										message={errors.address1?.message}
									/>
								</Field>

								<Field>
									<FieldLabel htmlFor="wh-address2">Address 2</FieldLabel>
									<Input
										id="wh-address2"
										placeholder="Your Address 2"
										aria-invalid={Boolean(errors.address2)}
										aria-describedby={
											errors.address2 ? "wh-address2-err" : undefined
										}
										{...register("address2")}
									/>
									<FieldErrorText
										id="wh-address2-err"
										message={errors.address2?.message}
									/>
								</Field>

								<Field>
									<FieldLabel htmlFor="wh-address3">Address 3</FieldLabel>
									<Input
										id="wh-address3"
										placeholder="Your Address 3"
										aria-invalid={Boolean(errors.address3)}
										aria-describedby={
											errors.address3 ? "wh-address3-err" : undefined
										}
										{...register("address3")}
									/>
									<FieldErrorText
										id="wh-address3-err"
										message={errors.address3?.message}
									/>
								</Field>

								<Field>
									<FieldLabel htmlFor="wh-city">
										City/Town
										<RequiredMark />
									</FieldLabel>
									<Input
										id="wh-city"
										placeholder="Your City/Town"
										aria-invalid={Boolean(errors.city)}
										aria-describedby={errors.city ? "wh-city-err" : undefined}
										{...register("city")}
									/>
									<FieldErrorText
										id="wh-city-err"
										message={errors.city?.message}
									/>
								</Field>

								<Field>
									<FieldLabel htmlFor="wh-state">
										State
										<RequiredMark />
									</FieldLabel>
									<Input
										id="wh-state"
										placeholder="Your State"
										aria-invalid={Boolean(errors.state)}
										aria-describedby={errors.state ? "wh-state-err" : undefined}
										{...register("state")}
									/>
									<FieldErrorText
										id="wh-state-err"
										message={errors.state?.message}
									/>
								</Field>

								<Field>
									<FieldLabel htmlFor="wh-pinCode">
										Pin code
										<RequiredMark />
									</FieldLabel>
									<Input
										id="wh-pinCode"
										type="text"
										placeholder="Your Pin Code"
										aria-invalid={Boolean(errors.pinCode)}
										aria-describedby={
											errors.pinCode ? "wh-pinCode-err" : undefined
										}
										{...register("pinCode")}
									/>
									<FieldErrorText
										id="wh-pinCode-err"
										message={errors.pinCode?.message}
									/>
								</Field>

								<Field>
									<FieldLabel htmlFor="wh-country">
										Country
										<RequiredMark />
									</FieldLabel>
									<Controller
										name="country"
										control={control}
										render={({ field }) => (
											<Select
												value={field.value}
												onValueChange={(val) => field.onChange(val ?? "US")}
											>
												<SelectTrigger
													id="wh-country"
													className="w-full"
													aria-invalid={Boolean(errors.country)}
												>
													<SelectValue placeholder="Your Country">
														{COUNTRY_LABELS[field.value]}
													</SelectValue>
												</SelectTrigger>
												<SelectContent>
													{COUNTRIES.map((c) => (
														<SelectItem key={c.value} value={c.value}>
															{c.label}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										)}
									/>
									<FieldErrorText
										id="wh-country-err"
										message={errors.country?.message}
									/>
								</Field>
							</FormSection>
						</div>

						<DialogFooter className="shrink-0 border-t border-border bg-popover px-6 py-4">
							<Button
								type="button"
								variant="ghost"
								disabled={isSubmitting}
								onClick={() => requestClose(false)}
							>
								Cancel
							</Button>
							<Button type="submit" disabled={isSubmitting}>
								{isSubmitting ? (
									<>
										<IconLoader2 className="size-4 animate-spin" />
										Saving…
									</>
								) : isEdit ? (
									"Save changes"
								) : (
									"Save warehouse"
								)}
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>

			<AlertDialog
				open={confirmDiscardOpen}
				onOpenChange={setConfirmDiscardOpen}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Discard unsaved changes?</AlertDialogTitle>
						<AlertDialogDescription>
							You have unsaved changes. Closing now will discard them.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Keep editing</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							onClick={() => {
								setConfirmDiscardOpen(false);
								onOpenChange(false);
							}}
						>
							Discard
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
