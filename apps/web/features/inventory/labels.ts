import type { FulfillmentType } from "@workspace/shared";

export const FULFILLMENT_LABELS: Record<FulfillmentType, string> = {
	DROPSHIP: "Dropship",
	FBA: "FBA",
	FBM: "FBM",
	WFS: "WFS",
};
