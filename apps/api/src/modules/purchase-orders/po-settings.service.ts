import {
	type PoSettingsDto,
	poCountrySchema,
	type UpsertPoSettingsInput,
} from "@workspace/shared";
import type {
	MediaAsset,
	PoSettings,
	PrismaClient,
} from "../../generated/prisma/client";
import { AppError } from "../../lib/app-error";
import type { ImageStorageRegistry } from "../../lib/storage/storage-registry";
import { resolveWorkspaceCatalogAccess } from "../catalog/catalog-lookup";
import { toMediaAssetDto } from "../media/media.service";

type PoSettingsWithLogo = PoSettings & {
	logoAsset: Pick<
		MediaAsset,
		"id" | "provider" | "storageKey" | "width" | "height" | "deletedAt"
	> | null;
};

export function toPoSettingsDto(
	row: PoSettingsWithLogo,
	registry: ImageStorageRegistry,
): PoSettingsDto {
	const logo = toMediaAssetDto(row.logoAsset, registry);
	return {
		id: row.id,
		workspaceId: row.workspaceId,
		logoAssetId: logo ? row.logoAssetId : null,
		logoUrl: logo?.url ?? null,
		companyName: row.companyName,
		tradingName: row.tradingName,
		addressLine: row.addressLine,
		city: row.city,
		state: row.state,
		zipCode: row.zipCode,
		country: row.country
			? poCountrySchema.catch("US").parse(row.country)
			: null,
		phone: row.phone,
		website: row.website,
		taxId: row.taxId,
		vatNumber: row.vatNumber,
		poSenderEmail: row.poSenderEmail,
		invoiceSenderEmail: row.invoiceSenderEmail,
		invoiceScanEmail: row.invoiceScanEmail,
		ccTeamPo: row.ccTeamPo,
		ccTeamInvoice: row.ccTeamInvoice,
		bccAll: row.bccAll,
		poPrefix: row.poPrefix,
		nextPoNumber: row.nextPoNumber,
		defaultPaymentTerms: row.defaultPaymentTerms,
		defaultCurrency: row.defaultCurrency,
		invoicePrefix: row.invoicePrefix,
		nextInvoiceNumber: row.nextInvoiceNumber,
		defaultDueDays: row.defaultDueDays,
		defaultInvoiceCurrency: row.defaultInvoiceCurrency,
		defaultTaxRateBps: row.defaultTaxRateBps,
		invoiceTemplateStyle: row.invoiceTemplateStyle,
		bankName: row.bankName,
		accountName: row.accountName,
		accountNumber: row.accountNumber,
		routingNumber: row.routingNumber,
		swiftBic: row.swiftBic,
		iban: row.iban,
		onlinePaymentUrl: row.onlinePaymentUrl,
		poStandardTerms: row.poStandardTerms,
		invoiceStandardNotes: row.invoiceStandardNotes,
		latePaymentPolicy: row.latePaymentPolicy,
		updatedAt: row.updatedAt.toISOString(),
	};
}

export async function getPoSettings(
	db: PrismaClient,
	registry: ImageStorageRegistry,
	params: { userId: string; workspaceId: string },
): Promise<PoSettingsDto | null> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:read",
	);

	const row = await db.poSettings.findUnique({
		where: { workspaceId: workspace.id },
		include: { logoAsset: true },
	});

	return row ? toPoSettingsDto(row, registry) : null;
}

export async function upsertPoSettings(
	db: PrismaClient,
	registry: ImageStorageRegistry,
	params: {
		userId: string;
		workspaceId: string;
		input: UpsertPoSettingsInput;
	},
): Promise<PoSettingsDto> {
	const workspace = await resolveWorkspaceCatalogAccess(
		db,
		params.userId,
		params.workspaceId,
		"purchase-order:write",
	);

	if (params.input.logoAssetId) {
		const asset = await db.mediaAsset.findFirst({
			where: {
				id: params.input.logoAssetId,
				workspaceId: workspace.id,
				deletedAt: null,
			},
			select: { id: true },
		});
		if (!asset) {
			throw new AppError(400, "Logo media asset not found in workspace");
		}
	}

	const data = {
		logoAssetId: params.input.logoAssetId ?? null,
		companyName: params.input.companyName,
		tradingName: params.input.tradingName ?? null,
		addressLine: params.input.addressLine,
		city: params.input.city ?? null,
		state: params.input.state ?? null,
		zipCode: params.input.zipCode ?? null,
		country: params.input.country ?? null,
		phone: params.input.phone ?? null,
		website: params.input.website ?? null,
		taxId: params.input.taxId ?? null,
		vatNumber: params.input.vatNumber ?? null,
		poSenderEmail: params.input.poSenderEmail,
		invoiceSenderEmail: params.input.invoiceSenderEmail ?? null,
		invoiceScanEmail: params.input.invoiceScanEmail ?? null,
		ccTeamPo: params.input.ccTeamPo ?? null,
		ccTeamInvoice: params.input.ccTeamInvoice ?? null,
		bccAll: params.input.bccAll ?? null,
		poPrefix: params.input.poPrefix ?? null,
		nextPoNumber: params.input.nextPoNumber,
		defaultPaymentTerms: params.input.defaultPaymentTerms ?? null,
		defaultCurrency: params.input.defaultCurrency,
		invoicePrefix: params.input.invoicePrefix ?? null,
		nextInvoiceNumber: params.input.nextInvoiceNumber,
		defaultDueDays: params.input.defaultDueDays ?? null,
		defaultInvoiceCurrency: params.input.defaultInvoiceCurrency ?? null,
		defaultTaxRateBps: params.input.defaultTaxRateBps ?? null,
		invoiceTemplateStyle: params.input.invoiceTemplateStyle,
		bankName: params.input.bankName ?? null,
		accountName: params.input.accountName ?? null,
		accountNumber: params.input.accountNumber ?? null,
		routingNumber: params.input.routingNumber ?? null,
		swiftBic: params.input.swiftBic ?? null,
		iban: params.input.iban ?? null,
		onlinePaymentUrl: params.input.onlinePaymentUrl ?? null,
		poStandardTerms: params.input.poStandardTerms ?? null,
		invoiceStandardNotes: params.input.invoiceStandardNotes ?? null,
		latePaymentPolicy: params.input.latePaymentPolicy ?? null,
	};

	const row = await db.poSettings.upsert({
		where: { workspaceId: workspace.id },
		create: {
			workspaceId: workspace.id,
			...data,
		},
		update: data,
		include: { logoAsset: true },
	});

	return toPoSettingsDto(row, registry);
}
