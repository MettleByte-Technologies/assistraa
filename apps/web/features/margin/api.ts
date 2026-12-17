import type {
	BulkDeleteMarginInput,
	BulkUpdateMarginInput,
	MarginFilterQuery,
	MarginListQuery,
	MarginRowDto,
	Paginated,
	UpdateMarginCostsInput,
} from "@workspace/shared";
import { api, http } from "@/lib/axios";

function basePath(workspaceId: string): string {
	return `/api/workspaces/${workspaceId}/margin`;
}

function filterParams(query: MarginFilterQuery) {
	return {
		sortBy: query.sortBy,
		sortOrder: query.sortOrder,
		...(query.brandId ? { brandId: query.brandId } : {}),
		...(query.asin ? { asin: query.asin } : {}),
		...(query.productName ? { productName: query.productName } : {}),
		...(query.sku ? { sku: query.sku } : {}),
		...(query.cogs !== undefined ? { cogs: query.cogs } : {}),
	};
}

export function listMarginRows(
	workspaceId: string,
	query: MarginListQuery,
): Promise<Paginated<MarginRowDto>> {
	return http.get<Paginated<MarginRowDto>>(basePath(workspaceId), {
		params: {
			page: query.page,
			pageSize: query.pageSize,
			...filterParams(query),
		},
	});
}

export async function updateMarginCosts(
	workspaceId: string,
	variantId: string,
	input: UpdateMarginCostsInput,
): Promise<MarginRowDto> {
	const res = await http.patch<{ row: MarginRowDto }, UpdateMarginCostsInput>(
		`${basePath(workspaceId)}/${variantId}`,
		input,
	);
	return res.row;
}

export function bulkUpdateMargin(
	workspaceId: string,
	input: BulkUpdateMarginInput,
): Promise<{ updatedVariants: number; updatedProducts: number }> {
	return http.post<
		{ updatedVariants: number; updatedProducts: number },
		BulkUpdateMarginInput
	>(`${basePath(workspaceId)}/bulk/update`, input);
}

export function bulkDeleteMargin(
	workspaceId: string,
	input: BulkDeleteMarginInput,
): Promise<{ ids: string[] }> {
	return http.post<{ ids: string[] }, BulkDeleteMarginInput>(
		`${basePath(workspaceId)}/bulk/delete`,
		input,
	);
}

export async function copyMarginVariant(
	workspaceId: string,
	variantId: string,
): Promise<MarginRowDto> {
	const res = await http.post<{ row: MarginRowDto }>(
		`${basePath(workspaceId)}/${variantId}/copy`,
	);
	return res.row;
}

export async function downloadMarginCsv(
	workspaceId: string,
	query: MarginFilterQuery,
): Promise<void> {
	const response = await api.get<Blob>(`${basePath(workspaceId)}/export`, {
		params: filterParams(query),
		responseType: "blob",
	});

	const url = URL.createObjectURL(response.data);
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = "margin-export.csv";
	anchor.style.display = "none";
	document.body.appendChild(anchor);
	anchor.click();
	anchor.remove();
	URL.revokeObjectURL(url);
}
