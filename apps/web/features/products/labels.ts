import type {
	FulfillmentType,
	SalesChannel,
	StockStatus,
} from "@workspace/shared";

export const FULFILLMENT_LABELS: Record<FulfillmentType, string> = {
	DROPSHIP: "Dropship",
	FBA: "FBA",
	FBM: "FBM",
	WFS: "WFS",
};

export const SALES_CHANNEL_LABELS: Record<SalesChannel, string> = {
	AMAZON: "Amazon",
	SHOPIFY: "Shopify",
	WALMART: "Walmart",
};

export const STOCK_STATUS_LABELS: Record<StockStatus, string> = {
	OUT_OF_STOCK: "Out of stock",
	LOW_STOCK: "Low stock",
	IN_STOCK: "In stock",
};

export type ProductStatusTabValue = "ALL" | StockStatus;

export const STATUS_TAB_OPTIONS: ReadonlyArray<{
	value: ProductStatusTabValue;
	label: string;
}> = [
	{ value: "ALL", label: "All products" },
	{ value: "IN_STOCK", label: STOCK_STATUS_LABELS.IN_STOCK },
	{ value: "LOW_STOCK", label: STOCK_STATUS_LABELS.LOW_STOCK },
	{ value: "OUT_OF_STOCK", label: STOCK_STATUS_LABELS.OUT_OF_STOCK },
];
