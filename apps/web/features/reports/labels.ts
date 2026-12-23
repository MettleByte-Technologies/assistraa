import type {
	ImportTargetField,
	ReportFinalizePhase,
	ReportImportErrorCode,
	ReportImportStatus,
	ReportStatus,
	SalesChannel,
} from "@workspace/shared";

export const REPORT_CHANNEL_LABELS: Record<SalesChannel, string> = {
	AMAZON: "Amazon",
	SHOPIFY: "Shopify",
	WALMART: "Walmart",
};

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
	DRAFT: "Draft",
	DONE: "Done",
};

export const REPORT_COST_STATUS_LABELS = {
	OK: "OK",
	MISSING: "COGS missing",
} as const;

export const REPORT_ORDER_DELETE_ERROR_LABELS = {
	NOT_COMPLETED:
		"Order lines can only be deleted after the latest import completes.",
	REPORT_DONE: "Order lines cannot be deleted from a Done report.",
	NOT_FOUND:
		"This order line could not be found. It may have already been deleted.",
} as const;

export const REPORT_COST_PATCH_ERROR_LABELS = {
	NOT_COMPLETED: "Costs can only be edited after the latest import completes.",
	REPORT_DONE: "Costs cannot be edited on a Done report.",
	NOT_FOUND:
		"This variant cost row could not be found or has no remaining order lines.",
	INVALID_AMOUNT:
		"Invalid cost amount. Enter a non-negative amount like 12.50.",
	RATE_LIMIT:
		"Too many cost updates in a short time. Please wait a moment and try again.",
} as const;

export const REPORT_SUMMARY_ERROR_LABELS = {
	REPORT_DONE:
		"This report has already been saved and can no longer be edited.",
	NOT_COMPLETED:
		"This report can only be edited after its latest import completes.",
	NO_ORDER_LINES:
		"Add or import at least one order line before saving this report.",
	MAX_FIXED_EXPENSES: "A report can have at most 100 fixed expenses.",
	DELETE_IMPORT_RUNNING:
		"This report cannot be deleted while an import is still in progress.",
	NOT_FOUND: "This report or item could not be found.",
	VALIDATION: "Please check the entered values and try again.",
	RATE_LIMIT: "Too many requests. Please wait a moment and try again.",
} as const;

export const REPORT_IMPORT_STATUS_LABELS: Record<ReportImportStatus, string> = {
	UPLOADING: "Uploading",
	NEEDS_SKUS: "Missing SKUs",
	READY: "Ready to import",
	FINALIZING: "Importing orders",
	COMPLETED: "Import complete",
	FAILED: "Import failed",
	CANCELLED: "Cancelled",
};

export const REPORT_IMPORT_ERROR_LABELS: Record<ReportImportErrorCode, string> =
	{
		column_count: "Row has a different number of columns than the header",
		cell_too_long: "A cell exceeds the 2,000-character limit",
		missing_order_id: "Order ID is missing",
		missing_date: "Order date is missing",
		invalid_date: "Order date must be a valid DD-MM-YY or DD-MM-YYYY date",
		missing_product_name: "Product name is missing",
		product_name_length: "Product name exceeds 200 characters",
		variant_name_length: "Variant name exceeds 100 characters",
		variant_type_length: "Variant type exceeds 100 characters",
		asin_format: "ASIN must be letters and digits only (up to 20 characters)",
		invalid_quantity: "Quantity must be a whole number between 1 and 100,000",
		invalid_price: "Item price must be a non-negative decimal amount",
		invalid_discount: "Discount must be blank or a non-negative decimal amount",
		invalid_incentive:
			"Walmart incentive must be blank or a non-negative decimal amount",
		invalid_sku: "SKU cannot contain spaces or exceed 64 characters",
	};

export const REPORT_IMPORT_PHASE_LABELS: Record<ReportFinalizePhase, string> = {
	DEDUPING: "Removing duplicates",
	ENSURING_LOOKUPS: "Preparing brands and categories",
	MATCHING_VARIANTS: "Matching SKUs",
	CREATING_PRODUCTS: "Creating new products",
	CREATING_VARIANTS: "Creating new variants",
	COPYING_COSTS: "Copying costs",
	INSERTING_ORDER_LINES: "Importing orders",
	COMPLETED: "Finishing",
};

export const REPORT_FAILURE_CODE_LABELS: Record<string, string> = {
	PAYLOAD_TOO_LARGE: "The CSV file exceeds the 50 MB size limit.",
	UNSUPPORTED_ENCODING:
		"This file uses UTF-16 or binary encoding. Please save it as UTF-8 CSV and try again.",
	MISSING_HEADER: "The CSV file is empty or missing a header row.",
	INVALID_MAPPING:
		"One or more mapped columns do not exist in the CSV header row.",
	TOO_MANY_ROWS: "The CSV file exceeds the 200,000 data row limit.",
	CSV_RECORD_TOO_LARGE:
		"A row in the CSV file exceeds the 64 KB record size limit.",
	MALFORMED_CSV:
		"The CSV file has a malformed or unbalanced quote and could not be parsed.",
	UPLOAD_ABORTED: "The upload was interrupted before finishing.",
	INGEST_FAILED: "We could not finish reading your CSV file. Please try again.",
	FINALIZE_FAILED:
		"Something went wrong while importing orders. Your staged rows were kept so you can retry.",
	STALE_IMPORT:
		"The import timed out before finishing. You can retry importing or upload the CSV again.",
	STALE_TIMEOUT:
		"The import timed out after being inactive. Please try uploading or importing again.",
	WORKSPACE_BUSY:
		"Another import in this workspace was still finishing. Please wait a moment and click Import orders again.",
	CONFLICT:
		"This report already has an active import or is in a state that cannot be modified.",
};

export const REPORT_IMPORT_FIELD_META: Record<
	ImportTargetField,
	{ label: string; required: boolean }
> = {
	orderId: { label: "Order ID", required: true },
	orderDate: { label: "Order Date", required: true },
	productName: { label: "Product Name", required: true },
	quantity: { label: "Quantity", required: true },
	itemPrice: { label: "Item Price", required: true },
	orderStatus: { label: "Order Status", required: false },
	asin: { label: "ASIN", required: false },
	discount: { label: "Discount", required: false },
	walmartIncentive: { label: "Walmart Incentive", required: false },
	variantName: { label: "Variant Name", required: false },
	variantType: { label: "Variant Type", required: false },
	sku: { label: "SKU", required: false },
	fulfillmentType: { label: "Fulfillment Type", required: false },
};
