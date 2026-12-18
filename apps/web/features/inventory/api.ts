import type {
	BulkDeleteInventoryInput,
	BulkUpdateInventoryInput,
	InventoryFilterQuery,
	InventoryListQuery,
	InventoryListResponse,
	InventoryRowDto,
	UpdateInventoryInput,
} from "@workspace/shared";
import { api, http } from "@/lib/axios";

function basePath(workspaceId: string): string {
	return `/api/workspaces/${workspaceId}/inventory`;
}

function filterParams(query: InventoryFilterQuery) {
	return {
		sortBy: query.sortBy,
		sortOrder: query.sortOrder,
		...(query.brandId ? { brandId: query.brandId } : {}),
		...(query.asin ? { asin: query.asin } : {}),
		...(query.productName ? { productName: query.productName } : {}),
		...(query.sku ? { sku: query.sku } : {}),
	};
}

export function listInventoryRows(
	workspaceId: string,
	query: InventoryListQuery,
): Promise<InventoryListResponse> {
	return http.get<InventoryListResponse>(basePath(workspaceId), {
		params: {
			page: query.page,
			pageSize: query.pageSize,
			...filterParams(query),
		},
	});
}

export async function updateInventoryStock(
	workspaceId: string,
	variantId: string,
	input: UpdateInventoryInput,
): Promise<InventoryRowDto> {
	const res = await http.patch<{ row: InventoryRowDto }, UpdateInventoryInput>(
		`${basePath(workspaceId)}/${variantId}`,
		input,
	);
	return res.row;
}

export function bulkUpdateInventory(
	workspaceId: string,
	input: BulkUpdateInventoryInput,
): Promise<{ updatedVariants: number; updatedProducts: number }> {
	return http.post<
		{ updatedVariants: number; updatedProducts: number },
		BulkUpdateInventoryInput
	>(`${basePath(workspaceId)}/bulk/update`, input);
}

export function bulkDeleteInventory(
	workspaceId: string,
	input: BulkDeleteInventoryInput,
): Promise<{ ids: string[] }> {
	return http.post<{ ids: string[] }, BulkDeleteInventoryInput>(
		`${basePath(workspaceId)}/bulk/delete`,
		input,
	);
}

export async function downloadInventoryCsv(
	workspaceId: string,
	query: InventoryFilterQuery,
): Promise<void> {
	const response = await api.get<Blob>(`${basePath(workspaceId)}/export`, {
		params: filterParams(query),
		responseType: "blob",
	});

	const url = URL.createObjectURL(response.data);
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = "inventory-export.csv";
	anchor.style.display = "none";
	document.body.appendChild(anchor);
	anchor.click();
	anchor.remove();
	URL.revokeObjectURL(url);
}
