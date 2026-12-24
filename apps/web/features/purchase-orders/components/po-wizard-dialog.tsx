"use client";

import { AddIcon, TrashIcon } from "@assistra/icons";
import { IconLoader2, IconUpload, IconX } from "@tabler/icons-react";
import {
	computePoTotals,
	formatCostCentsForInput,
	formatCostInputOnBlur,
	formatPoNumber,
	type PoAttachmentInput,
	type PoCurrency,
	type PoPaymentMethod,
	type PoPaymentTerm,
	type PoShippingMethod,
	parseCostInput,
	poCurrencyValues,
	poPaymentMethodValues,
	poPaymentTermValues,
	poShippingMethodValues,
	type WarehouseDto,
} from "@workspace/shared";
import { Button } from "@workspace/ui/components/button";
import { DatePicker } from "@workspace/ui/components/date-picker";
import {
	Dialog,
	DialogContent,
	DialogDescription,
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
import {
	Stepper,
	type StepperStepItem,
} from "@workspace/ui/components/stepper";
import { Textarea } from "@workspace/ui/components/textarea";
import { toast } from "@workspace/ui/components/toast";
import { useEffect, useMemo, useRef, useState } from "react";
import { useWarehousesQuery } from "@/features/warehouses/hooks";
import { handleLiveMoneyChange } from "@/lib/money-input";
import { uploadPoAttachment } from "../api";
import { getPoErrorMessage } from "../errors";
import {
	useCreatePurchaseOrderMutation,
	usePoItemsQuery,
	usePoSettingsQuery,
	usePurchaseOrderQuery,
	useSendPurchaseOrderMutation,
	useSuppliersQuery,
	useUpdatePurchaseOrderMutation,
} from "../hooks";
import {
	formatPoCurrency,
	PO_CURRENCY_LABELS,
	PO_PAYMENT_METHOD_LABELS,
	PO_PAYMENT_TERM_LABELS,
	PO_SHIPPING_METHOD_LABELS,
} from "../labels";
import { PoTemplatePreview } from "./po-template-preview";

const DEFAULT_SUPPLIER_NOTES =
	"Please ensure all boxes are labeled with our FBA FNSKU. Include packing list in English.";

const WIZARD_STEPS: readonly StepperStepItem[] = [
	{ key: "supplier", title: "Supplier & Delivery" },
	{ key: "items", title: "Line Items" },
	{ key: "charges", title: "Charges & Payment" },
	{ key: "review", title: "Review" },
	{ key: "send", title: "Send Email" },
];

interface DraftLineItem {
	key: string;
	poItemId: string | null;
	itemName: string;
	sku: string;
	quantity: string;
	unitPrice: string;
}

function formatWarehouseAddress(w: WarehouseDto): string {
	return [w.address1, w.address2, w.city, w.state, w.pinCode, w.country]
		.filter(Boolean)
		.join(", ");
}

function todayIso(): string {
	return new Date().toISOString().slice(0, 10);
}

function safeParseCents(raw: string): number {
	try {
		return parseCostInput(raw);
	} catch {
		return 0;
	}
}

interface PoWizardDialogProps {
	open: boolean;
	workspaceId: string;
	editingPoId: string | null;
	onOpenChange: (open: boolean) => void;
}

export function PoWizardDialog({
	open,
	workspaceId,
	editingPoId,
	onOpenChange,
}: PoWizardDialogProps) {
	const isEdit = Boolean(editingPoId);
	const { data: settings } = usePoSettingsQuery(open ? workspaceId : null);
	const { data: existingPo } = usePurchaseOrderQuery(
		open && editingPoId ? workspaceId : null,
		editingPoId,
	);
	const { data: suppliersData } = useSuppliersQuery(open ? workspaceId : null, {
		page: 1,
		pageSize: 100,
		status: "ACTIVE",
		sortBy: "name",
		sortOrder: "asc",
	});
	const { data: warehousesData } = useWarehousesQuery(
		open ? workspaceId : null,
		{
			page: 1,
			pageSize: 100,
			status: "ACTIVE",
			sortBy: "name",
			sortOrder: "asc",
		},
	);
	const { data: poItemsData } = usePoItemsQuery(open ? workspaceId : null, {
		page: 1,
		pageSize: 100,
		sortBy: "name",
		sortOrder: "asc",
	});

	const suppliers = suppliersData?.items ?? [];
	const warehouses = warehousesData?.items ?? [];
	const catalogItems = poItemsData?.items ?? [];

	const createMutation = useCreatePurchaseOrderMutation(workspaceId);
	const updateMutation = useUpdatePurchaseOrderMutation(workspaceId);
	const sendMutation = useSendPurchaseOrderMutation(workspaceId);

	const [step, setStep] = useState(0);
	const [supplierId, setSupplierId] = useState("");
	const [supplierEmail, setSupplierEmail] = useState("");
	const [supplierContact, setSupplierContact] = useState("");
	const [warehouseId, setWarehouseId] = useState("");
	const [deliveryAddress, setDeliveryAddress] = useState("");
	const [poDate, setPoDate] = useState(todayIso());
	const [expectedDeliveryDate, setExpectedDeliveryDate] = useState("");
	const [internalNotes, setInternalNotes] = useState("");
	const [supplierNotes, setSupplierNotes] = useState(DEFAULT_SUPPLIER_NOTES);
	const [attachments, setAttachments] = useState<PoAttachmentInput[]>([]);
	const [uploadingFile, setUploadingFile] = useState(false);
	const [uploadError, setUploadError] = useState<string | null>(null);
	const [isDragging, setIsDragging] = useState(false);
	const fileInputRef = useRef<HTMLInputElement | null>(null);

	const [lineItems, setLineItems] = useState<DraftLineItem[]>([
		{
			key: "line-1",
			poItemId: null,
			itemName: "",
			sku: "",
			quantity: "1",
			unitPrice: "0.00",
		},
	]);

	const [shippingCost, setShippingCost] = useState("");
	const [shippingMethod, setShippingMethod] = useState<PoShippingMethod | "">(
		"",
	);
	const [dutyCost, setDutyCost] = useState("");
	const [otherCharges, setOtherCharges] = useState("");
	const [paymentTerms, setPaymentTerms] = useState<PoPaymentTerm>("NET_30");
	const [paymentMethod, setPaymentMethod] =
		useState<PoPaymentMethod>("BANK_TRANSFER");
	const [paymentDueDate, setPaymentDueDate] = useState("");
	const [currency, setCurrency] = useState<PoCurrency>("USD");

	const [savedPoId, setSavedPoId] = useState<string | null>(null);
	const initializedSessionRef = useRef<string | null>(null);

	// Reset or populate only once per modal open session (ignore background refetches)
	useEffect(() => {
		if (!open) {
			initializedSessionRef.current = null;
			setUploadError(null);
			return;
		}

		const sessionKey = editingPoId ?? "__create__";
		if (initializedSessionRef.current === sessionKey) {
			return;
		}

		if (isEdit) {
			if (!existingPo || existingPo.id !== editingPoId) return;
			initializedSessionRef.current = sessionKey;
			setStep(0);
			setSavedPoId(editingPoId);
			setSupplierId(existingPo.supplierId);
			setSupplierEmail(existingPo.supplierEmail ?? "");
			setSupplierContact(existingPo.supplierContact ?? "");
			setWarehouseId(existingPo.warehouseId);
			setDeliveryAddress(existingPo.deliveryAddress);
			setPoDate(existingPo.poDate);
			setExpectedDeliveryDate(existingPo.expectedDeliveryDate ?? "");
			setInternalNotes(existingPo.internalNotes ?? "");
			setSupplierNotes(existingPo.supplierNotes ?? DEFAULT_SUPPLIER_NOTES);
			setAttachments(
				existingPo.attachments.map((a) => ({
					mediaAssetId: a.mediaAssetId,
					fileName: a.fileName,
				})),
			);
			setLineItems(
				existingPo.lineItems.map((li, idx) => ({
					key: `line-${idx}-${li.id}`,
					poItemId: li.poItemId,
					itemName: li.itemName,
					sku: li.sku ?? "",
					quantity: String(li.quantity),
					unitPrice: formatCostCentsForInput(li.unitPriceCents),
				})),
			);
			setShippingCost(
				existingPo.shippingCostCents > 0
					? formatCostCentsForInput(existingPo.shippingCostCents)
					: "",
			);
			setShippingMethod(existingPo.shippingMethod ?? "");
			setDutyCost(
				existingPo.dutyCents > 0
					? formatCostCentsForInput(existingPo.dutyCents)
					: "",
			);
			setOtherCharges(
				existingPo.otherChargesCents > 0
					? formatCostCentsForInput(existingPo.otherChargesCents)
					: "",
			);
			setPaymentTerms(existingPo.paymentTerms);
			setPaymentMethod(existingPo.paymentMethod);
			setPaymentDueDate(existingPo.paymentDueDate ?? "");
			setCurrency(existingPo.currency);
		} else {
			initializedSessionRef.current = sessionKey;
			setStep(0);
			setSavedPoId(null);
			setSupplierId("");
			setSupplierEmail("");
			setSupplierContact("");
			setWarehouseId("");
			setDeliveryAddress("");
			setPoDate(todayIso());
			setExpectedDeliveryDate("");
			setInternalNotes("");
			setSupplierNotes(DEFAULT_SUPPLIER_NOTES);
			setAttachments([]);
			setLineItems([
				{
					key: `line-${Date.now()}`,
					poItemId: null,
					itemName: "",
					sku: "",
					quantity: "1",
					unitPrice: "0.00",
				},
			]);
			setShippingCost("");
			setShippingMethod("");
			setDutyCost("");
			setOtherCharges("");
			setPaymentTerms(settings?.defaultPaymentTerms ?? "NET_30");
			setPaymentMethod("BANK_TRANSFER");
			setPaymentDueDate("");
			setCurrency(settings?.defaultCurrency ?? "USD");
		}
	}, [open, isEdit, existingPo, editingPoId, settings]);

	const handleSupplierChange = (nextId: string | null) => {
		if (!nextId) return;
		setSupplierId(nextId);
		const found = suppliers.find((s) => s.id === nextId);
		if (found) {
			setSupplierEmail(found.email);
			setSupplierContact(found.phone);
			if (found.paymentTerms) setPaymentTerms(found.paymentTerms);
			if (found.defaultPaymentMethod)
				setPaymentMethod(found.defaultPaymentMethod);
			if (found.defaultWarehouseId) {
				const wh = warehouses.find((w) => w.id === found.defaultWarehouseId);
				if (wh) {
					setWarehouseId(wh.id);
					setDeliveryAddress(formatWarehouseAddress(wh));
				}
			}
		}
	};

	const handleWarehouseChange = (nextId: string | null) => {
		if (!nextId) return;
		setWarehouseId(nextId);
		const wh = warehouses.find((w) => w.id === nextId);
		if (wh) {
			setDeliveryAddress(formatWarehouseAddress(wh));
		}
	};

	const handleAttachmentUpload = async (files: FileList | null) => {
		if (!files || files.length === 0) return;
		setUploadingFile(true);
		setUploadError(null);
		try {
			const uploaded: PoAttachmentInput[] = [];
			for (const file of Array.from(files)) {
				const att = await uploadPoAttachment(workspaceId, file);
				uploaded.push(att);
			}
			setAttachments((prev) => [...prev, ...uploaded]);
			toast.add({ title: "Files uploaded", type: "success" });
		} catch (error) {
			const message = getPoErrorMessage(error);
			setUploadError(message);
			toast.add({ title: message, type: "error" });
		} finally {
			setUploadingFile(false);
			if (fileInputRef.current) {
				fileInputRef.current.value = "";
			}
		}
	};

	const parsedLineItems = useMemo(() => {
		return lineItems.map((li) => {
			const qty = Math.max(0, Number.parseInt(li.quantity, 10) || 0);
			const unitPriceCents = safeParseCents(li.unitPrice);
			return {
				key: li.key,
				poItemId: li.poItemId,
				itemName: li.itemName.trim(),
				sku: li.sku.trim() || undefined,
				quantity: qty,
				unitPriceCents,
			};
		});
	}, [lineItems]);

	const totals = useMemo(() => {
		return computePoTotals({
			lineItems: parsedLineItems,
			shippingCostCents: safeParseCents(shippingCost),
			dutyCents: safeParseCents(dutyCost),
			otherChargesCents: safeParseCents(otherCharges),
		});
	}, [parsedLineItems, shippingCost, dutyCost, otherCharges]);

	const previewPoNumber = existingPo
		? existingPo.poNumber
		: formatPoNumber(settings?.poPrefix, settings?.nextPoNumber ?? 1);

	const selectedSupplier = suppliers.find((s) => s.id === supplierId);
	const selectedWarehouse = warehouses.find((w) => w.id === warehouseId);

	const validateRequiredFields = (): boolean => {
		if (!supplierId || !warehouseId || !deliveryAddress.trim() || !poDate) {
			toast.add({
				title:
					"Please select a Supplier, Delivery Location, PO Date, and Full Address.",
				type: "error",
			});
			setStep(0);
			return false;
		}
		const validItems =
			parsedLineItems.length > 0 &&
			parsedLineItems.every((li) => li.itemName.length > 0 && li.quantity >= 1);
		if (!validItems) {
			toast.add({
				title:
					"Add at least one line item with an item name and quantity >= 1.",
				type: "error",
			});
			setStep(1);
			return false;
		}
		return true;
	};

	const persistDraft = async (): Promise<string | null> => {
		if (!validateRequiredFields()) return null;

		const payload = {
			supplierId,
			supplierEmail,
			supplierContact: supplierContact || undefined,
			warehouseId,
			deliveryAddress,
			poDate,
			expectedDeliveryDate: expectedDeliveryDate || null,
			internalNotes: internalNotes || undefined,
			supplierNotes: supplierNotes || undefined,
			lineItems: parsedLineItems,
			attachments,
			shippingCostCents: safeParseCents(shippingCost),
			shippingMethod: shippingMethod || null,
			dutyCents: safeParseCents(dutyCost),
			otherChargesCents: safeParseCents(otherCharges),
			paymentTerms,
			paymentMethod,
			paymentDueDate: paymentDueDate || null,
			currency,
		};

		try {
			if (savedPoId) {
				const updated = await updateMutation.mutateAsync({
					id: savedPoId,
					input: payload,
				});
				return updated.id;
			}
			const created = await createMutation.mutateAsync({
				...payload,
				action: "DRAFT",
			});
			setSavedPoId(created.id);
			return created.id;
		} catch (error) {
			toast.add({ title: getPoErrorMessage(error), type: "error" });
			return null;
		}
	};

	const handleSaveAsDraft = async () => {
		const id = await persistDraft();
		if (id) {
			toast.add({ title: "Purchase order saved as draft", type: "success" });
			onOpenChange(false);
		}
	};

	const handleConfirmSend = async () => {
		const id = savedPoId ?? (await persistDraft());
		if (!id) return;
		try {
			await sendMutation.mutateAsync(id);
			toast.add({
				title: "Purchase order emailed to supplier",
				type: "success",
			});
			onOpenChange(false);
		} catch (error) {
			toast.add({ title: getPoErrorMessage(error), type: "error" });
		}
	};

	const handleStepSelect = (idx: number) => {
		setStep(idx);
	};

	const isBusy =
		createMutation.isPending ||
		updateMutation.isPending ||
		sendMutation.isPending;

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="flex h-[92vh] max-w-5xl flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
				<DialogHeader className="shrink-0 space-y-3 border-b border-border px-6 py-4 pr-12">
					<div>
						<DialogTitle className="text-lg font-semibold tracking-tight text-foreground">
							{isEdit
								? `Edit Purchase Order ${previewPoNumber}`
								: "Create Purchase Order"}
						</DialogTitle>
						<DialogDescription className="text-sm text-muted-foreground">
							PO will be auto-numbered · Will be emailed to supplier on submit
						</DialogDescription>
					</div>
					<Stepper
						variant="reports"
						allowFreeNavigation
						steps={WIZARD_STEPS}
						currentStepIndex={step}
						onStepSelect={handleStepSelect}
					/>
				</DialogHeader>

				<div className="flex-1 overflow-y-auto px-6 py-5">
					{/* Step 1: Supplier & Delivery */}
					{step === 0 ? (
						<div className="space-y-6">
							<div className="space-y-3">
								<h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
									Supplier Information
								</h4>
								<div className="grid gap-4 sm:grid-cols-3">
									<Field>
										<FieldLabel>Supplier *</FieldLabel>
										<Select
											value={supplierId || null}
											onValueChange={handleSupplierChange}
										>
											<SelectTrigger>
												<SelectValue placeholder="Select supplier">
													{selectedSupplier?.name}
												</SelectValue>
											</SelectTrigger>
											<SelectContent>
												{suppliers.map((s) => (
													<SelectItem key={s.id} value={s.id}>
														{s.name}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</Field>
									<Field>
										<FieldLabel>Supplier Email</FieldLabel>
										<Input
											value={supplierEmail}
											onChange={(e) => setSupplierEmail(e.target.value)}
											placeholder="No Email added"
										/>
									</Field>
									<Field>
										<FieldLabel>Supplier Contact</FieldLabel>
										<Input
											value={supplierContact}
											onChange={(e) => setSupplierContact(e.target.value)}
											placeholder="No Number added"
										/>
									</Field>
								</div>
							</div>

							<div className="space-y-3 border-t border-border pt-4">
								<h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
									Delivery Details
								</h4>
								<div className="grid gap-4 sm:grid-cols-3">
									<Field>
										<FieldLabel>Delivery Location *</FieldLabel>
										<Select
											value={warehouseId || null}
											onValueChange={handleWarehouseChange}
										>
											<SelectTrigger>
												<SelectValue placeholder="Select warehouse">
													{selectedWarehouse?.name}
												</SelectValue>
											</SelectTrigger>
											<SelectContent>
												{warehouses.map((w) => (
													<SelectItem key={w.id} value={w.id}>
														{w.name}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</Field>
									<Field>
										<FieldLabel>Expected Delivery Date</FieldLabel>
										<DatePicker
											value={expectedDeliveryDate}
											onChange={setExpectedDeliveryDate}
											placeholder="Select Date"
										/>
									</Field>
									<Field>
										<FieldLabel>PO Date *</FieldLabel>
										<DatePicker
											value={poDate}
											onChange={setPoDate}
											placeholder="Select Date"
										/>
									</Field>
								</div>
								<Field>
									<FieldLabel>Full Address *</FieldLabel>
									<Textarea
										rows={2}
										value={deliveryAddress}
										onChange={(e) => setDeliveryAddress(e.target.value)}
										placeholder="Delivery street address, city, state, postal code"
									/>
								</Field>
							</div>

							<div className="space-y-3 border-t border-border pt-4">
								<h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
									Files &amp; Notes
								</h4>
								<div>
									<input
										ref={fileInputRef}
										type="file"
										multiple
										className="hidden"
										onChange={(e) => handleAttachmentUpload(e.target.files)}
									/>
									<button
										type="button"
										onClick={() => fileInputRef.current?.click()}
										onDragOver={(e) => {
											e.preventDefault();
											setIsDragging(true);
										}}
										onDragLeave={() => setIsDragging(false)}
										onDrop={(e) => {
											e.preventDefault();
											setIsDragging(false);
											void handleAttachmentUpload(e.dataTransfer.files);
										}}
										disabled={uploadingFile}
										className={`flex w-full items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-5 text-sm transition-colors ${
											isDragging
												? "border-primary bg-primary/5 text-primary"
												: "border-border bg-muted/20 text-muted-foreground hover:border-primary/50 hover:text-foreground"
										}`}
									>
										{uploadingFile ? (
											<IconLoader2 className="size-4 animate-spin" />
										) : (
											<IconUpload className="size-4" />
										)}
										<span>
											{uploadingFile
												? "Uploading..."
												: "Drag & Drop or Choose files"}
										</span>
									</button>
									{uploadError ? (
										<p className="mt-2 text-xs text-destructive">
											{uploadError}
										</p>
									) : null}
									{attachments.length > 0 ? (
										<div className="mt-2 flex flex-wrap gap-2">
											{attachments.map((att, idx) => (
												<span
													key={att.mediaAssetId}
													className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/40 px-3 py-1 text-xs text-foreground"
												>
													{att.fileName}
													<button
														type="button"
														className="text-muted-foreground hover:text-destructive"
														onClick={() =>
															setAttachments((prev) =>
																prev.filter((_, i) => i !== idx),
															)
														}
													>
														<IconX className="size-3.5" />
													</button>
												</span>
											))}
										</div>
									) : null}
								</div>
								<div className="grid gap-4 sm:grid-cols-2">
									<Field>
										<FieldLabel>Internal Notes</FieldLabel>
										<Textarea
											rows={3}
											value={internalNotes}
											onChange={(e) => setInternalNotes(e.target.value)}
											placeholder="Notes for your team (not sent to supplier)..."
										/>
									</Field>
									<Field>
										<FieldLabel>Supplier Notes</FieldLabel>
										<Textarea
											rows={3}
											value={supplierNotes}
											onChange={(e) => setSupplierNotes(e.target.value)}
										/>
									</Field>
								</div>
							</div>
						</div>
					) : null}

					{/* Step 2: Line Items */}
					{step === 1 ? (
						<div className="space-y-4">
							<div className="flex items-center justify-between">
								<h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
									Line Items
								</h4>
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={() =>
										setLineItems((prev) => [
											...prev,
											{
												key: `line-${Date.now()}-${prev.length}`,
												poItemId: null,
												itemName: "",
												sku: "",
												quantity: "1",
												unitPrice: "0.00",
											},
										])
									}
								>
									<AddIcon className="mr-1.5 size-4" />
									Add Line Item
								</Button>
							</div>

							<div className="overflow-x-auto">
								<table className="w-full text-sm">
									<thead className="text-xs font-medium text-muted-foreground">
										<tr>
											<th className="py-2 pl-0 pr-3 text-left">Catalog Item</th>
											<th className="px-3 py-2 text-left">Item Name *</th>
											<th className="px-3 py-2 text-left">SKU</th>
											<th className="px-3 py-2 text-right">Qty *</th>
											<th className="px-3 py-2 text-right">Unit Price *</th>
											<th className="px-3 py-2 text-right">Total</th>
											<th className="w-8 py-2 pl-2 pr-0" />
										</tr>
									</thead>
									<tbody>
										{lineItems.map((li, idx) => {
											const qty = Math.max(
												0,
												Number.parseInt(li.quantity, 10) || 0,
											);
											const priceCents = safeParseCents(li.unitPrice);
											const selectedCatalogItem = catalogItems.find(
												(c) => c.id === li.poItemId,
											);
											return (
												<tr key={li.key}>
													<td className="py-2 pl-0 pr-3">
														<Select
															value={li.poItemId || null}
															onValueChange={(val) => {
																const found = catalogItems.find(
																	(c) => c.id === val,
																);
																setLineItems((prev) =>
																	prev.map((row, i) =>
																		i === idx
																			? {
																					...row,
																					poItemId: found ? found.id : null,
																					itemName: found
																						? found.name
																						: row.itemName,
																					sku: found
																						? (found.sku ?? "")
																						: row.sku,
																					unitPrice: found
																						? formatCostCentsForInput(
																								found.cogsCents,
																							)
																						: row.unitPrice,
																				}
																			: row,
																	),
																);
															}}
														>
															<SelectTrigger className="w-44">
																<SelectValue placeholder="Custom Item">
																	{selectedCatalogItem?.name}
																</SelectValue>
															</SelectTrigger>
															<SelectContent>
																<SelectItem value="">Custom Item</SelectItem>
																{catalogItems.map((c) => (
																	<SelectItem key={c.id} value={c.id}>
																		{c.name}
																	</SelectItem>
																))}
															</SelectContent>
														</Select>
													</td>
													<td className="px-3 py-2">
														<Input
															value={li.itemName}
															onChange={(e) =>
																setLineItems((prev) =>
																	prev.map((r, i) =>
																		i === idx
																			? { ...r, itemName: e.target.value }
																			: r,
																	),
																)
															}
															placeholder="Item Name"
														/>
													</td>
													<td className="px-3 py-2">
														<Input
															value={li.sku}
															onChange={(e) =>
																setLineItems((prev) =>
																	prev.map((r, i) =>
																		i === idx
																			? { ...r, sku: e.target.value }
																			: r,
																	),
																)
															}
															placeholder="SKU"
														/>
													</td>
													<td className="px-3 py-2">
														<Input
															type="number"
															min={1}
															className="w-20 text-right tabular-nums"
															value={li.quantity}
															onChange={(e) =>
																setLineItems((prev) =>
																	prev.map((r, i) =>
																		i === idx
																			? { ...r, quantity: e.target.value }
																			: r,
																	),
																)
															}
														/>
													</td>
													<td className="px-3 py-2">
														<Input
															className="w-28 text-right tabular-nums"
															value={li.unitPrice}
															onChange={(e) =>
																handleLiveMoneyChange(e, (formatted) =>
																	setLineItems((prev) =>
																		prev.map((r, i) =>
																			i === idx
																				? { ...r, unitPrice: formatted }
																				: r,
																		),
																	),
																)
															}
															onBlur={(e) => {
																const formatted = formatCostInputOnBlur(
																	e.target.value,
																);
																if (formatted !== null) {
																	setLineItems((prev) =>
																		prev.map((r, i) =>
																			i === idx
																				? { ...r, unitPrice: formatted }
																				: r,
																		),
																	);
																}
															}}
															placeholder="0.00"
														/>
													</td>
													<td className="px-3 py-2 text-right font-medium tabular-nums">
														{formatPoCurrency(qty * priceCents, currency)}
													</td>
													<td className="py-2 pl-2 pr-0 text-right">
														<Button
															type="button"
															variant="ghost"
															size="icon-sm"
															disabled={lineItems.length <= 1}
															onClick={() =>
																setLineItems((prev) =>
																	prev.filter((_, i) => i !== idx),
																)
															}
														>
															<TrashIcon className="size-4 text-muted-foreground" />
														</Button>
													</td>
												</tr>
											);
										})}
									</tbody>
									<tfoot>
										<tr>
											<td colSpan={4} />
											<td className="px-3 pt-4 text-right text-sm font-medium text-muted-foreground">
												Subtotal
											</td>
											<td className="px-3 pt-4 text-right text-sm font-semibold tabular-nums text-foreground">
												{formatPoCurrency(totals.subtotalCents, currency)}
											</td>
											<td />
										</tr>
									</tfoot>
								</table>
							</div>
						</div>
					) : null}

					{/* Step 3: Charges & Payment */}
					{step === 2 ? (
						<div className="space-y-6">
							<Field className="max-w-xs">
								<FieldLabel>PO Number</FieldLabel>
								<Input value={previewPoNumber} readOnly disabled />
							</Field>

							<div className="space-y-3 border-t border-border pt-4">
								<h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
									Additional Charges
								</h4>
								<div className="grid gap-4 sm:grid-cols-2">
									<Field>
										<FieldLabel>Shipping Cost</FieldLabel>
										<Input
											value={shippingCost}
											onChange={(e) =>
												handleLiveMoneyChange(e, setShippingCost)
											}
											onBlur={() => {
												const formatted = formatCostInputOnBlur(shippingCost);
												if (formatted !== null) setShippingCost(formatted);
											}}
											placeholder="$00.00"
										/>
									</Field>
									<Field>
										<FieldLabel>Shipping Method</FieldLabel>
										<Select
											value={shippingMethod || null}
											onValueChange={(v) =>
												setShippingMethod((v as PoShippingMethod) ?? "")
											}
										>
											<SelectTrigger>
												<SelectValue placeholder="Choose an option...">
													{shippingMethod
														? PO_SHIPPING_METHOD_LABELS[shippingMethod]
														: undefined}
												</SelectValue>
											</SelectTrigger>
											<SelectContent>
												<SelectItem value="">None</SelectItem>
												{poShippingMethodValues.map((m) => (
													<SelectItem key={m} value={m}>
														{PO_SHIPPING_METHOD_LABELS[m]}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</Field>
									<Field>
										<FieldLabel>Import Duty / Taxes</FieldLabel>
										<Input
											value={dutyCost}
											onChange={(e) => handleLiveMoneyChange(e, setDutyCost)}
											onBlur={() => {
												const formatted = formatCostInputOnBlur(dutyCost);
												if (formatted !== null) setDutyCost(formatted);
											}}
											placeholder="$00.00"
										/>
									</Field>
									<Field>
										<FieldLabel>Other Charges</FieldLabel>
										<Input
											value={otherCharges}
											onChange={(e) =>
												handleLiveMoneyChange(e, setOtherCharges)
											}
											onBlur={() => {
												const formatted = formatCostInputOnBlur(otherCharges);
												if (formatted !== null) setOtherCharges(formatted);
											}}
											placeholder="$00.00"
										/>
									</Field>
								</div>
							</div>

							<div className="space-y-3 border-t border-border pt-4">
								<h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
									Payment Details
								</h4>
								<div className="grid gap-4 sm:grid-cols-2">
									<Field>
										<FieldLabel>Payment Terms *</FieldLabel>
										<Select
											value={paymentTerms}
											onValueChange={(v) =>
												v && setPaymentTerms(v as PoPaymentTerm)
											}
										>
											<SelectTrigger>
												<SelectValue placeholder="Choose an option...">
													{PO_PAYMENT_TERM_LABELS[paymentTerms]}
												</SelectValue>
											</SelectTrigger>
											<SelectContent>
												{poPaymentTermValues.map((t) => (
													<SelectItem key={t} value={t}>
														{PO_PAYMENT_TERM_LABELS[t]}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</Field>
									<Field>
										<FieldLabel>Payment Method *</FieldLabel>
										<Select
											value={paymentMethod}
											onValueChange={(v) =>
												v && setPaymentMethod(v as PoPaymentMethod)
											}
										>
											<SelectTrigger>
												<SelectValue placeholder="Choose an option...">
													{PO_PAYMENT_METHOD_LABELS[paymentMethod]}
												</SelectValue>
											</SelectTrigger>
											<SelectContent>
												{poPaymentMethodValues.map((m) => (
													<SelectItem key={m} value={m}>
														{PO_PAYMENT_METHOD_LABELS[m]}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</Field>
									<Field>
										<FieldLabel>Payment Due Date</FieldLabel>
										<DatePicker
											value={paymentDueDate}
											onChange={setPaymentDueDate}
											placeholder="Select Date"
										/>
									</Field>
									<Field>
										<FieldLabel>Currency</FieldLabel>
										<Select
											value={currency}
											onValueChange={(v) => v && setCurrency(v as PoCurrency)}
										>
											<SelectTrigger>
												<SelectValue placeholder="Choose an option...">
													{PO_CURRENCY_LABELS[currency]}
												</SelectValue>
											</SelectTrigger>
											<SelectContent>
												{poCurrencyValues.map((c) => (
													<SelectItem key={c} value={c}>
														{PO_CURRENCY_LABELS[c]}
													</SelectItem>
												))}
											</SelectContent>
										</Select>
									</Field>
								</div>
							</div>

							<div className="rounded-lg border border-border bg-muted/30 p-4">
								<div className="flex items-center justify-between text-sm">
									<span className="text-muted-foreground">Subtotal</span>
									<span className="tabular-nums">
										{formatPoCurrency(totals.subtotalCents, currency)}
									</span>
								</div>
								<div className="mt-2 flex items-center justify-between border-t border-border pt-2 text-base font-semibold">
									<span>Total PO Value</span>
									<span className="tabular-nums">
										{formatPoCurrency(totals.totalCents, currency)}
									</span>
								</div>
							</div>
						</div>
					) : null}

					{/* Step 4: Review */}
					{step === 3 ? (
						<div className="grid gap-6 sm:grid-cols-2">
							<div className="space-y-3 rounded-lg border border-border p-4">
								<h4 className="text-sm font-semibold">Email Summary</h4>
								<dl className="space-y-2 text-sm">
									<div>
										<dt className="text-xs text-muted-foreground">From</dt>
										<dd>{settings?.poSenderEmail ?? "—"}</dd>
									</div>
									<div>
										<dt className="text-xs text-muted-foreground">To</dt>
										<dd>{supplierEmail || "No supplier email"}</dd>
									</div>
									<div>
										<dt className="text-xs text-muted-foreground">Subject</dt>
										<dd>
											Purchase Order {previewPoNumber} from{" "}
											{settings?.companyName ?? "Assistra"}
										</dd>
									</div>
								</dl>
							</div>

							<div className="space-y-3 rounded-lg border border-border p-4">
								<h4 className="text-sm font-semibold">PO Summary</h4>
								<dl className="space-y-2 text-sm">
									<div className="flex justify-between">
										<dt className="text-muted-foreground">PO Number</dt>
										<dd className="font-medium">{previewPoNumber}</dd>
									</div>
									<div className="flex justify-between">
										<dt className="text-muted-foreground">Supplier</dt>
										<dd>{selectedSupplier?.name ?? "—"}</dd>
									</div>
									<div className="flex justify-between">
										<dt className="text-muted-foreground">Delivery To</dt>
										<dd>{selectedWarehouse?.name ?? "—"}</dd>
									</div>
									<div className="flex justify-between">
										<dt className="text-muted-foreground">Line Items</dt>
										<dd>
											{parsedLineItems.length} ({totals.totalUnits} units)
										</dd>
									</div>
									<div className="flex justify-between border-t border-border pt-2 font-semibold">
										<dt>Total PO Value</dt>
										<dd className="tabular-nums">
											{formatPoCurrency(totals.totalCents, currency)}
										</dd>
									</div>
								</dl>
							</div>
						</div>
					) : null}

					{/* Step 5: Send Email / Direct Template Preview */}
					{step === 4 ? (
						<div className="space-y-3">
							<div className="flex flex-wrap items-center justify-between gap-2">
								<h4 className="text-sm font-semibold">
									Purchase Order Preview
								</h4>
								<span className="text-xs text-muted-foreground">
									Recipient: {supplierEmail || "No email provided"}
								</span>
							</div>
							<PoTemplatePreview
								poNumber={previewPoNumber}
								poDate={poDate}
								currency={currency}
								settings={settings}
								supplier={selectedSupplier}
								supplierEmail={supplierEmail}
								supplierContact={supplierContact}
								warehouse={selectedWarehouse}
								deliveryAddress={deliveryAddress}
								lineItems={parsedLineItems}
								subtotalCents={totals.subtotalCents}
								shippingCostCents={safeParseCents(shippingCost)}
								shippingMethod={shippingMethod}
								dutyCents={safeParseCents(dutyCost)}
								otherChargesCents={safeParseCents(otherCharges)}
								totalCents={totals.totalCents}
								supplierNotes={supplierNotes}
							/>
						</div>
					) : null}
				</div>

				<div className="flex shrink-0 items-center justify-between border-t border-border px-6 py-4">
					<Button
						type="button"
						variant="outline"
						onClick={() => onOpenChange(false)}
						disabled={isBusy}
					>
						Cancel
					</Button>

					<div className="flex items-center gap-2">
						{step > 0 ? (
							<Button
								type="button"
								variant="outline"
								disabled={isBusy}
								onClick={() => setStep((s) => Math.max(0, s - 1))}
							>
								Back
							</Button>
						) : null}

						{step < 3 ? (
							<Button
								key="next-step"
								type="button"
								onClick={() => setStep((s) => s + 1)}
							>
								Next
							</Button>
						) : null}

						{step === 3 ? (
							<>
								<Button
									key="save-draft"
									type="button"
									variant="outline"
									disabled={isBusy}
									onClick={handleSaveAsDraft}
								>
									Save as Draft
								</Button>
								<Button
									key="next-preview"
									type="button"
									disabled={isBusy}
									onClick={() => setStep(4)}
								>
									Next: Preview &amp; Send
								</Button>
							</>
						) : null}

						{step === 4 ? (
							<Button
								key="confirm-send"
								type="button"
								disabled={isBusy || !supplierEmail.trim()}
								onClick={handleConfirmSend}
							>
								{sendMutation.isPending ? (
									<IconLoader2 className="mr-1.5 size-4 animate-spin" />
								) : null}
								Confirm &amp; Send PO
							</Button>
						) : null}
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}
