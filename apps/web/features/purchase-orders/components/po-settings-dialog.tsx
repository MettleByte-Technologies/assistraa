"use client";

import {
	IconLoader2,
	IconPhoto,
	IconTrash,
	IconUpload,
} from "@tabler/icons-react";
import {
	type InvoiceDueDays,
	type InvoiceTemplateStyle,
	invoiceDueDaysValues,
	invoiceTemplateStyleValues,
	type PoCountryCode,
	type PoCurrency,
	type PoPaymentTerm,
	poCountryValues,
	poCurrencyValues,
	poPaymentTermValues,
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
import {
	Stepper,
	type StepperStepItem,
} from "@workspace/ui/components/stepper";
import { Textarea } from "@workspace/ui/components/textarea";
import { toast } from "@workspace/ui/components/toast";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { HttpUrlInput, stripHttpScheme } from "@/components/http-url-input";
import { uploadMediaAsset } from "@/features/products/api";
import { getPoErrorMessage } from "../errors";
import { usePoSettingsQuery, useUpsertPoSettingsMutation } from "../hooks";
import {
	INVOICE_DUE_DAYS_LABELS,
	INVOICE_TEMPLATE_STYLE_LABELS,
	PO_COUNTRY_LABELS,
	PO_CURRENCY_LABELS,
	PO_PAYMENT_TERM_LABELS,
} from "../labels";

const SETTINGS_STEPS: readonly StepperStepItem[] = [
	{ key: "company", title: "Company" },
	{ key: "email", title: "Email" },
	{ key: "po-numbering", title: "PO Defaults" },
	{ key: "invoice", title: "Invoice" },
	{ key: "bank", title: "Bank" },
	{ key: "terms", title: "Terms" },
];

interface PoSettingsFormValues {
	logoAssetId: string | null;
	logoUrl: string | null;
	companyName: string;
	tradingName: string;
	addressLine: string;
	city: string;
	state: string;
	zipCode: string;
	country: PoCountryCode | "";
	phone: string;
	website: string;
	taxId: string;
	vatNumber: string;
	poSenderEmail: string;
	invoiceSenderEmail: string;
	invoiceScanEmail: string;
	ccTeamPo: string;
	ccTeamInvoice: string;
	bccAll: string;
	poPrefix: string;
	nextPoNumber: string;
	defaultPaymentTerms: PoPaymentTerm | "";
	defaultCurrency: PoCurrency;
	invoicePrefix: string;
	nextInvoiceNumber: string;
	defaultDueDays: InvoiceDueDays | "";
	defaultInvoiceCurrency: PoCurrency | "";
	defaultTaxRate: string;
	invoiceTemplateStyle: InvoiceTemplateStyle;
	bankName: string;
	accountName: string;
	accountNumber: string;
	routingNumber: string;
	swiftBic: string;
	iban: string;
	onlinePaymentUrl: string;
	poStandardTerms: string;
	invoiceStandardNotes: string;
	latePaymentPolicy: string;
}

const EMPTY_VALUES: PoSettingsFormValues = {
	logoAssetId: null,
	logoUrl: null,
	companyName: "",
	tradingName: "",
	addressLine: "",
	city: "",
	state: "",
	zipCode: "",
	country: "US",
	phone: "",
	website: "",
	taxId: "",
	vatNumber: "",
	poSenderEmail: "",
	invoiceSenderEmail: "",
	invoiceScanEmail: "",
	ccTeamPo: "",
	ccTeamInvoice: "",
	bccAll: "",
	poPrefix: "po-2026-",
	nextPoNumber: "1",
	defaultPaymentTerms: "NET_30",
	defaultCurrency: "USD",
	invoicePrefix: "INV-",
	nextInvoiceNumber: "1",
	defaultDueDays: "",
	defaultInvoiceCurrency: "",
	defaultTaxRate: "",
	invoiceTemplateStyle: "MODERN_TEAL",
	bankName: "",
	accountName: "",
	accountNumber: "",
	routingNumber: "",
	swiftBic: "",
	iban: "",
	onlinePaymentUrl: "",
	poStandardTerms: "",
	invoiceStandardNotes: "",
	latePaymentPolicy: "",
};

interface PoSettingsDialogProps {
	open: boolean;
	workspaceId: string;
	onOpenChange: (open: boolean) => void;
}

export function PoSettingsDialog({
	open,
	workspaceId,
	onOpenChange,
}: PoSettingsDialogProps) {
	const { data: settings } = usePoSettingsQuery(open ? workspaceId : null);
	const upsertMutation = useUpsertPoSettingsMutation(workspaceId);
	const [step, setStep] = useState(0);
	const [uploadingLogo, setUploadingLogo] = useState(false);
	const fileInputRef = useRef<HTMLInputElement | null>(null);

	const form = useForm<PoSettingsFormValues>({
		defaultValues: EMPTY_VALUES,
	});

	const logoUrl = form.watch("logoUrl");

	useEffect(() => {
		if (!open) return;
		setStep(0);
		if (settings) {
			form.reset({
				logoAssetId: settings.logoAssetId,
				logoUrl: settings.logoUrl,
				companyName: settings.companyName,
				tradingName: settings.tradingName ?? "",
				addressLine: settings.addressLine,
				city: settings.city ?? "",
				state: settings.state ?? "",
				zipCode: settings.zipCode ?? "",
				country: settings.country ?? "",
				phone: settings.phone ?? "",
				website: settings.website ? stripHttpScheme(settings.website) : "",
				taxId: settings.taxId ?? "",
				vatNumber: settings.vatNumber ?? "",
				poSenderEmail: settings.poSenderEmail,
				invoiceSenderEmail: settings.invoiceSenderEmail ?? "",
				invoiceScanEmail: settings.invoiceScanEmail ?? "",
				ccTeamPo: settings.ccTeamPo ?? "",
				ccTeamInvoice: settings.ccTeamInvoice ?? "",
				bccAll: settings.bccAll ?? "",
				poPrefix: settings.poPrefix ?? "",
				nextPoNumber: String(settings.nextPoNumber),
				defaultPaymentTerms: settings.defaultPaymentTerms ?? "",
				defaultCurrency: settings.defaultCurrency,
				invoicePrefix: settings.invoicePrefix ?? "",
				nextInvoiceNumber: String(settings.nextInvoiceNumber),
				defaultDueDays: settings.defaultDueDays ?? "",
				defaultInvoiceCurrency: settings.defaultInvoiceCurrency ?? "",
				defaultTaxRate:
					settings.defaultTaxRateBps !== null
						? String(settings.defaultTaxRateBps / 100)
						: "",
				invoiceTemplateStyle: settings.invoiceTemplateStyle,
				bankName: settings.bankName ?? "",
				accountName: settings.accountName ?? "",
				accountNumber: settings.accountNumber ?? "",
				routingNumber: settings.routingNumber ?? "",
				swiftBic: settings.swiftBic ?? "",
				iban: settings.iban ?? "",
				onlinePaymentUrl: settings.onlinePaymentUrl
					? stripHttpScheme(settings.onlinePaymentUrl)
					: "",
				poStandardTerms: settings.poStandardTerms ?? "",
				invoiceStandardNotes: settings.invoiceStandardNotes ?? "",
				latePaymentPolicy: settings.latePaymentPolicy ?? "",
			});
		} else {
			form.reset(EMPTY_VALUES);
		}
	}, [open, settings, form]);

	const handleLogoSelect = async (file: File | undefined) => {
		if (!file) return;
		if (file.size > 2 * 1024 * 1024) {
			toast.add({ title: "Logo must be 2 MB or smaller.", type: "error" });
			return;
		}
		setUploadingLogo(true);
		try {
			const asset = await uploadMediaAsset(workspaceId, file);
			form.setValue("logoAssetId", asset.id);
			form.setValue("logoUrl", asset.url);
			toast.add({ title: "Logo uploaded", type: "success" });
		} catch (error) {
			toast.add({ title: getPoErrorMessage(error), type: "error" });
		} finally {
			setUploadingLogo(false);
		}
	};

	const onSubmit = form.handleSubmit(async (values) => {
		if (
			!values.companyName.trim() ||
			!values.addressLine.trim() ||
			!values.poSenderEmail.trim()
		) {
			toast.add({
				title: "Company Name, Address Line, and PO Sender Email are required.",
				type: "error",
			});
			return;
		}

		const nextPo = Number.parseInt(values.nextPoNumber, 10);
		const nextInv = Number.parseInt(values.nextInvoiceNumber, 10);
		const taxPct = values.defaultTaxRate.trim()
			? Math.round(Number.parseFloat(values.defaultTaxRate) * 100)
			: null;

		const normalizedWebsite = values.website.trim()
			? `https://${stripHttpScheme(values.website.trim())}`
			: null;
		const normalizedPaymentUrl = values.onlinePaymentUrl.trim()
			? `https://${stripHttpScheme(values.onlinePaymentUrl.trim())}`
			: null;

		try {
			await upsertMutation.mutateAsync({
				logoAssetId: values.logoAssetId,
				companyName: values.companyName,
				tradingName: values.tradingName || null,
				addressLine: values.addressLine,
				city: values.city || null,
				state: values.state || null,
				zipCode: values.zipCode || null,
				country: values.country || null,
				phone: values.phone || null,
				website: normalizedWebsite,
				taxId: values.taxId || null,
				vatNumber: values.vatNumber || null,
				poSenderEmail: values.poSenderEmail,
				invoiceSenderEmail: values.invoiceSenderEmail || null,
				invoiceScanEmail: values.invoiceScanEmail || null,
				ccTeamPo: values.ccTeamPo || null,
				ccTeamInvoice: values.ccTeamInvoice || null,
				bccAll: values.bccAll || null,
				poPrefix: values.poPrefix || null,
				nextPoNumber: Number.isNaN(nextPo) ? 1 : Math.max(1, nextPo),
				defaultPaymentTerms: values.defaultPaymentTerms || null,
				defaultCurrency: values.defaultCurrency,
				invoicePrefix: values.invoicePrefix || null,
				nextInvoiceNumber: Number.isNaN(nextInv) ? 1 : Math.max(1, nextInv),
				defaultDueDays: values.defaultDueDays || null,
				defaultInvoiceCurrency: values.defaultInvoiceCurrency || null,
				defaultTaxRateBps:
					taxPct !== null && !Number.isNaN(taxPct) ? taxPct : null,
				invoiceTemplateStyle: values.invoiceTemplateStyle,
				bankName: values.bankName || null,
				accountName: values.accountName || null,
				accountNumber: values.accountNumber || null,
				routingNumber: values.routingNumber || null,
				swiftBic: values.swiftBic || null,
				iban: values.iban || null,
				onlinePaymentUrl: normalizedPaymentUrl,
				poStandardTerms: values.poStandardTerms || null,
				invoiceStandardNotes: values.invoiceStandardNotes || null,
				latePaymentPolicy: values.latePaymentPolicy || null,
			});
			toast.add({ title: "PO & Invoice Settings saved", type: "success" });
			onOpenChange(false);
		} catch (error) {
			toast.add({ title: getPoErrorMessage(error), type: "error" });
		}
	});

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="flex h-[88vh] max-h-[90vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
				<DialogHeader className="shrink-0 space-y-4 border-b border-border px-6 py-4">
					<div>
						<DialogTitle className="text-lg font-semibold tracking-tight text-foreground">
							PO &amp; Invoice Settings
						</DialogTitle>
						<DialogDescription className="text-sm text-muted-foreground">
							These settings populate POs, invoices, and email templates
							automatically.
						</DialogDescription>
					</div>
					<Stepper
						variant="reports"
						allowFreeNavigation
						steps={SETTINGS_STEPS}
						currentStepIndex={step}
						onStepSelect={setStep}
					/>
				</DialogHeader>

				<form onSubmit={onSubmit} className="flex min-h-0 flex-1 flex-col">
					<div className="flex-1 overflow-y-auto px-6 py-5">
						{/* Step 0: Company Profile */}
						{step === 0 ? (
							<div className="space-y-5">
								<div className="flex items-center gap-4">
									<div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted/30">
										{logoUrl ? (
											<img
												src={logoUrl}
												alt="Company logo"
												className="size-full object-contain p-1.5"
											/>
										) : (
											<IconPhoto className="size-6 text-muted-foreground" />
										)}
									</div>
									<div className="flex flex-1 flex-col gap-1.5">
										<div className="flex flex-wrap items-center gap-2">
											<span className="text-sm font-medium text-foreground">
												Company Logo *
											</span>
											<input
												ref={fileInputRef}
												type="file"
												accept="image/png,image/svg+xml"
												className="hidden"
												onChange={(e) => handleLogoSelect(e.target.files?.[0])}
											/>
											<Button
												type="button"
												variant="outline"
												size="sm"
												disabled={uploadingLogo}
												onClick={() => fileInputRef.current?.click()}
											>
												{uploadingLogo ? (
													<IconLoader2 className="mr-1.5 size-3.5 animate-spin" />
												) : (
													<IconUpload className="mr-1.5 size-3.5" />
												)}
												{logoUrl ? "Change Logo" : "Upload Logo"}
											</Button>
											{logoUrl ? (
												<Button
													type="button"
													variant="ghost"
													size="sm"
													onClick={() => {
														form.setValue("logoAssetId", null);
														form.setValue("logoUrl", null);
													}}
												>
													<IconTrash className="mr-1 size-3.5 text-muted-foreground" />
													Remove
												</Button>
											) : null}
										</div>
										<p className="text-xs text-muted-foreground">
											PNG or SVG, max 2 MB. Appears top-left on all documents.
										</p>
									</div>
								</div>

								<div className="grid gap-4 sm:grid-cols-2">
									<Field>
										<FieldLabel>Company Name *</FieldLabel>
										<Input
											{...form.register("companyName", {
												required: "Required",
											})}
											placeholder="e.g. Assistra Inc."
										/>
									</Field>
									<Field>
										<FieldLabel>Trading Name / DBA</FieldLabel>
										<Input
											{...form.register("tradingName")}
											placeholder="e.g. Assistra"
										/>
									</Field>
									<Field className="sm:col-span-2">
										<FieldLabel>Address Line *</FieldLabel>
										<Input
											{...form.register("addressLine", {
												required: "Required",
											})}
											placeholder="100 Market St, Suite 400"
										/>
									</Field>
									<Field>
										<FieldLabel>City</FieldLabel>
										<Input
											{...form.register("city")}
											placeholder="e.g. San Francisco"
										/>
									</Field>
									<Field>
										<FieldLabel>State / Province</FieldLabel>
										<Input
											{...form.register("state")}
											placeholder="e.g. California"
										/>
									</Field>
									<Field>
										<FieldLabel>ZIP / Postal Code</FieldLabel>
										<Input
											{...form.register("zipCode")}
											placeholder="e.g. 94105"
										/>
									</Field>
									<Field>
										<FieldLabel>Country</FieldLabel>
										<Controller
											control={form.control}
											name="country"
											render={({ field }) => (
												<Select
													value={field.value || null}
													onValueChange={(v) => field.onChange(v ?? "")}
												>
													<SelectTrigger>
														<SelectValue placeholder="Select country">
															{field.value
																? PO_COUNTRY_LABELS[field.value]
																: undefined}
														</SelectValue>
													</SelectTrigger>
													<SelectContent>
														<SelectItem value="">None</SelectItem>
														{poCountryValues.map((c) => (
															<SelectItem key={c} value={c}>
																{PO_COUNTRY_LABELS[c]}
															</SelectItem>
														))}
													</SelectContent>
												</Select>
											)}
										/>
									</Field>
									<Field>
										<FieldLabel>Phone</FieldLabel>
										<Input
											{...form.register("phone")}
											placeholder="+1 415 555 0100"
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
													placeholder="company.com"
												/>
											)}
										/>
									</Field>
									<Field>
										<FieldLabel>Tax ID / EIN</FieldLabel>
										<Input
											{...form.register("taxId")}
											placeholder="e.g. 12-3456789"
										/>
									</Field>
									<Field>
										<FieldLabel>VAT / GST Number</FieldLabel>
										<Input
											{...form.register("vatNumber")}
											placeholder="Optional"
										/>
									</Field>
								</div>
							</div>
						) : null}

						{/* Step 1: Email Configuration */}
						{step === 1 ? (
							<div className="grid gap-4 sm:grid-cols-2">
								<Field>
									<FieldLabel>PO Sender Email *</FieldLabel>
									<Input
										type="email"
										{...form.register("poSenderEmail", {
											required: "Required",
										})}
										placeholder="po@company.com"
									/>
								</Field>
								<Field>
									<FieldLabel>Invoice Sender Email</FieldLabel>
									<Input
										type="email"
										{...form.register("invoiceSenderEmail")}
										placeholder="billing@company.com"
									/>
								</Field>
								<Field className="sm:col-span-2">
									<FieldLabel>Invoice Scan / Accounts Payable Email</FieldLabel>
									<Input
										type="email"
										{...form.register("invoiceScanEmail")}
										placeholder="ap@company.com"
									/>
								</Field>
								<Field>
									<FieldLabel>CC Team on POs</FieldLabel>
									<Input
										{...form.register("ccTeamPo")}
										placeholder="ops@company.com, buyer@company.com"
									/>
								</Field>
								<Field>
									<FieldLabel>CC Team on Invoices</FieldLabel>
									<Input
										{...form.register("ccTeamInvoice")}
										placeholder="finance@company.com"
									/>
								</Field>
								<Field className="sm:col-span-2">
									<FieldLabel>BCC (POs &amp; Invoices)</FieldLabel>
									<Input
										{...form.register("bccAll")}
										placeholder="archive@company.com"
									/>
								</Field>
							</div>
						) : null}

						{/* Step 2: PO Numbering */}
						{step === 2 ? (
							<div className="grid gap-4 sm:grid-cols-2">
								<Field>
									<FieldLabel>PO Number Prefix</FieldLabel>
									<Input
										{...form.register("poPrefix")}
										placeholder="po-2026-"
									/>
								</Field>
								<Field>
									<FieldLabel>Next PO Number</FieldLabel>
									<Input
										type="number"
										min={1}
										{...form.register("nextPoNumber")}
									/>
								</Field>
								<Field>
									<FieldLabel>Default Payment Terms</FieldLabel>
									<Controller
										control={form.control}
										name="defaultPaymentTerms"
										render={({ field }) => (
											<Select
												value={field.value || null}
												onValueChange={(v) => field.onChange(v ?? "")}
											>
												<SelectTrigger>
													<SelectValue placeholder="Select terms">
														{field.value
															? PO_PAYMENT_TERM_LABELS[field.value]
															: undefined}
													</SelectValue>
												</SelectTrigger>
												<SelectContent>
													<SelectItem value="">None</SelectItem>
													{poPaymentTermValues.map((t) => (
														<SelectItem key={t} value={t}>
															{PO_PAYMENT_TERM_LABELS[t]}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										)}
									/>
								</Field>
								<Field>
									<FieldLabel>Default Currency</FieldLabel>
									<Controller
										control={form.control}
										name="defaultCurrency"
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
													{poCurrencyValues.map((c) => (
														<SelectItem key={c} value={c}>
															{PO_CURRENCY_LABELS[c]}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										)}
									/>
								</Field>
							</div>
						) : null}

						{/* Step 3: Invoice Numbering & Defaults */}
						{step === 3 ? (
							<div className="grid gap-4 sm:grid-cols-2">
								<Field>
									<FieldLabel>Invoice Number Prefix</FieldLabel>
									<Input
										{...form.register("invoicePrefix")}
										placeholder="INV-"
									/>
								</Field>
								<Field>
									<FieldLabel>Next Invoice Number</FieldLabel>
									<Input
										type="number"
										min={1}
										{...form.register("nextInvoiceNumber")}
									/>
								</Field>
								<Field>
									<FieldLabel>Default Due Days</FieldLabel>
									<Controller
										control={form.control}
										name="defaultDueDays"
										render={({ field }) => (
											<Select
												value={field.value || null}
												onValueChange={(v) => field.onChange(v ?? "")}
											>
												<SelectTrigger>
													<SelectValue placeholder="Select due days">
														{field.value
															? INVOICE_DUE_DAYS_LABELS[field.value]
															: undefined}
													</SelectValue>
												</SelectTrigger>
												<SelectContent>
													<SelectItem value="">None</SelectItem>
													{invoiceDueDaysValues.map((d) => (
														<SelectItem key={d} value={d}>
															{INVOICE_DUE_DAYS_LABELS[d]}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										)}
									/>
								</Field>
								<Field>
									<FieldLabel>Default Invoice Currency</FieldLabel>
									<Controller
										control={form.control}
										name="defaultInvoiceCurrency"
										render={({ field }) => (
											<Select
												value={field.value || null}
												onValueChange={(v) => field.onChange(v ?? "")}
											>
												<SelectTrigger>
													<SelectValue placeholder="Select currency">
														{field.value
															? PO_CURRENCY_LABELS[field.value]
															: undefined}
													</SelectValue>
												</SelectTrigger>
												<SelectContent>
													<SelectItem value="">None</SelectItem>
													{poCurrencyValues.map((c) => (
														<SelectItem key={c} value={c}>
															{PO_CURRENCY_LABELS[c]}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										)}
									/>
								</Field>
								<Field>
									<FieldLabel>Default Tax Rate (%)</FieldLabel>
									<Input
										type="number"
										step="0.01"
										min={0}
										max={100}
										{...form.register("defaultTaxRate")}
										placeholder="0.00"
									/>
								</Field>
								<Field>
									<FieldLabel>Invoice Template Style</FieldLabel>
									<Controller
										control={form.control}
										name="invoiceTemplateStyle"
										render={({ field }) => (
											<Select
												value={field.value}
												onValueChange={(v) =>
													field.onChange(v as InvoiceTemplateStyle)
												}
											>
												<SelectTrigger>
													<SelectValue placeholder="Select template">
														{INVOICE_TEMPLATE_STYLE_LABELS[field.value]}
													</SelectValue>
												</SelectTrigger>
												<SelectContent>
													{invoiceTemplateStyleValues.map((s) => (
														<SelectItem key={s} value={s}>
															{INVOICE_TEMPLATE_STYLE_LABELS[s]}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										)}
									/>
								</Field>
							</div>
						) : null}

						{/* Step 4: Bank & Payment Details */}
						{step === 4 ? (
							<div className="grid gap-4 sm:grid-cols-2">
								<Field>
									<FieldLabel>Bank Name</FieldLabel>
									<Input
										{...form.register("bankName")}
										placeholder="e.g. Mercury / Chase"
									/>
								</Field>
								<Field>
									<FieldLabel>Account Name</FieldLabel>
									<Input
										{...form.register("accountName")}
										placeholder="e.g. Assistra Inc."
									/>
								</Field>
								<Field>
									<FieldLabel>Account Number</FieldLabel>
									<Input
										type="password"
										{...form.register("accountNumber")}
										placeholder="••••••••"
									/>
								</Field>
								<Field>
									<FieldLabel>Routing Number</FieldLabel>
									<Input
										{...form.register("routingNumber")}
										placeholder="9-digit routing number"
									/>
								</Field>
								<Field>
									<FieldLabel>SWIFT / BIC</FieldLabel>
									<Input
										{...form.register("swiftBic")}
										placeholder="Optional"
									/>
								</Field>
								<Field>
									<FieldLabel>IBAN</FieldLabel>
									<Input {...form.register("iban")} placeholder="Optional" />
								</Field>
								<Field className="sm:col-span-2">
									<FieldLabel>Accept Online Payment (URL)</FieldLabel>
									<Controller
										control={form.control}
										name="onlinePaymentUrl"
										render={({ field }) => (
											<HttpUrlInput
												value={field.value}
												onValueChange={field.onChange}
												placeholder="pay.stripe.com/..."
											/>
										)}
									/>
								</Field>
							</div>
						) : null}

						{/* Step 5: Default Terms & Notes */}
						{step === 5 ? (
							<div className="space-y-4">
								<Field>
									<FieldLabel>PO Standard Terms</FieldLabel>
									<Textarea
										rows={3}
										{...form.register("poStandardTerms")}
										placeholder="Footer of every PO"
									/>
								</Field>
								<Field>
									<FieldLabel>Invoice Standard Notes</FieldLabel>
									<Textarea
										rows={3}
										{...form.register("invoiceStandardNotes")}
										placeholder="Footer of every invoice"
									/>
								</Field>
								<Field>
									<FieldLabel>Late Payment Policy</FieldLabel>
									<Input
										{...form.register("latePaymentPolicy")}
										placeholder="e.g. 1.5% monthly fee on overdue balances"
									/>
								</Field>
							</div>
						) : null}
					</div>

					<DialogFooter className="shrink-0 flex-row items-center justify-between border-t border-border px-6 py-4 sm:justify-between">
						<Button
							type="button"
							variant="outline"
							onClick={() => onOpenChange(false)}
							disabled={upsertMutation.isPending}
						>
							Cancel
						</Button>

						<div className="flex items-center gap-2">
							{step > 0 ? (
								<Button
									type="button"
									variant="outline"
									onClick={() => setStep((s) => Math.max(0, s - 1))}
									disabled={upsertMutation.isPending}
								>
									Back
								</Button>
							) : null}

							{step < SETTINGS_STEPS.length - 1 ? (
								<Button
									key="next"
									type="button"
									onClick={() =>
										setStep((s) => Math.min(SETTINGS_STEPS.length - 1, s + 1))
									}
								>
									Next
								</Button>
							) : (
								<Button
									key="save"
									type="submit"
									disabled={upsertMutation.isPending}
								>
									{upsertMutation.isPending ? (
										<IconLoader2 className="mr-1.5 size-4 animate-spin" />
									) : null}
									Save Settings
								</Button>
							)}
						</div>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
