import type {
	CreatePoItemInput,
	CreatePurchaseOrderInput,
	CreateSupplierInput,
	ExportPurchaseOrdersCsvInput,
	Paginated,
	PoItemDto,
	PoItemListQuery,
	PoSettingsDto,
	PurchaseOrderDetailDto,
	PurchaseOrderListQuery,
	PurchaseOrderListResponseDto,
	SupplierDto,
	SupplierListQuery,
	UpdatePoItemInput,
	UpdatePurchaseOrderInput,
	UpdateSupplierInput,
	UpsertPoSettingsInput,
} from "@workspace/shared";
import { api, http } from "@/lib/axios";

function basePath(workspaceId: string): string {
	return `/api/workspaces/${workspaceId}/purchase-orders`;
}

// ============================================================================
// Suppliers
// ============================================================================

export function listSuppliers(
	workspaceId: string,
	query: SupplierListQuery,
): Promise<Paginated<SupplierDto>> {
	return http.get<Paginated<SupplierDto>>(
		`${basePath(workspaceId)}/suppliers`,
		{
			params: {
				page: query.page,
				pageSize: query.pageSize,
				sortBy: query.sortBy,
				sortOrder: query.sortOrder,
				...(query.search ? { search: query.search } : {}),
				...(query.status ? { status: query.status } : {}),
			},
		},
	);
}

export async function getSupplier(
	workspaceId: string,
	id: string,
): Promise<SupplierDto> {
	const res = await http.get<{ supplier: SupplierDto }>(
		`${basePath(workspaceId)}/suppliers/${id}`,
	);
	return res.supplier;
}

export async function createSupplier(
	workspaceId: string,
	input: CreateSupplierInput,
): Promise<SupplierDto> {
	const res = await http.post<{ supplier: SupplierDto }, CreateSupplierInput>(
		`${basePath(workspaceId)}/suppliers`,
		input,
	);
	return res.supplier;
}

export async function updateSupplier(
	workspaceId: string,
	id: string,
	input: UpdateSupplierInput,
): Promise<SupplierDto> {
	const res = await http.patch<{ supplier: SupplierDto }, UpdateSupplierInput>(
		`${basePath(workspaceId)}/suppliers/${id}`,
		input,
	);
	return res.supplier;
}

export function deleteSupplier(
	workspaceId: string,
	id: string,
): Promise<{ id: string }> {
	return http.delete<{ id: string }>(
		`${basePath(workspaceId)}/suppliers/${id}`,
	);
}

// ============================================================================
// PO Items
// ============================================================================

export function listPoItems(
	workspaceId: string,
	query: PoItemListQuery,
): Promise<Paginated<PoItemDto>> {
	return http.get<Paginated<PoItemDto>>(`${basePath(workspaceId)}/items`, {
		params: {
			page: query.page,
			pageSize: query.pageSize,
			sortBy: query.sortBy,
			sortOrder: query.sortOrder,
			...(query.search ? { search: query.search } : {}),
			...(query.brandId ? { brandId: query.brandId } : {}),
		},
	});
}

export async function createPoItem(
	workspaceId: string,
	input: CreatePoItemInput,
): Promise<PoItemDto> {
	const res = await http.post<{ item: PoItemDto }, CreatePoItemInput>(
		`${basePath(workspaceId)}/items`,
		input,
	);
	return res.item;
}

export async function updatePoItem(
	workspaceId: string,
	id: string,
	input: UpdatePoItemInput,
): Promise<PoItemDto> {
	const res = await http.patch<{ item: PoItemDto }, UpdatePoItemInput>(
		`${basePath(workspaceId)}/items/${id}`,
		input,
	);
	return res.item;
}

export function deletePoItem(
	workspaceId: string,
	id: string,
): Promise<{ id: string }> {
	return http.delete<{ id: string }>(`${basePath(workspaceId)}/items/${id}`);
}

// ============================================================================
// PO & Invoice Settings
// ============================================================================

export async function getPoSettings(
	workspaceId: string,
): Promise<PoSettingsDto | null> {
	const res = await http.get<{ settings: PoSettingsDto | null }>(
		`${basePath(workspaceId)}/settings`,
	);
	return res.settings;
}

export async function upsertPoSettings(
	workspaceId: string,
	input: UpsertPoSettingsInput,
): Promise<PoSettingsDto> {
	const res = await http.put<
		{ settings: PoSettingsDto },
		UpsertPoSettingsInput
	>(`${basePath(workspaceId)}/settings`, input);
	return res.settings;
}

// ============================================================================
// Purchase Orders
// ============================================================================

export function listPurchaseOrders(
	workspaceId: string,
	query: PurchaseOrderListQuery,
): Promise<PurchaseOrderListResponseDto> {
	return http.get<PurchaseOrderListResponseDto>(basePath(workspaceId), {
		params: {
			page: query.page,
			pageSize: query.pageSize,
			sortBy: query.sortBy,
			sortOrder: query.sortOrder,
			...(query.search ? { search: query.search } : {}),
			...(query.status ? { status: query.status } : {}),
			...(query.dateFrom ? { dateFrom: query.dateFrom } : {}),
			...(query.dateTo ? { dateTo: query.dateTo } : {}),
		},
	});
}

export async function getPurchaseOrder(
	workspaceId: string,
	id: string,
): Promise<PurchaseOrderDetailDto> {
	const res = await http.get<{ purchaseOrder: PurchaseOrderDetailDto }>(
		`${basePath(workspaceId)}/${id}`,
	);
	return res.purchaseOrder;
}

export async function createPurchaseOrder(
	workspaceId: string,
	input: CreatePurchaseOrderInput,
): Promise<PurchaseOrderDetailDto> {
	const res = await http.post<
		{ purchaseOrder: PurchaseOrderDetailDto },
		CreatePurchaseOrderInput
	>(basePath(workspaceId), input);
	return res.purchaseOrder;
}

export async function updatePurchaseOrder(
	workspaceId: string,
	id: string,
	input: UpdatePurchaseOrderInput,
): Promise<PurchaseOrderDetailDto> {
	const res = await http.patch<
		{ purchaseOrder: PurchaseOrderDetailDto },
		UpdatePurchaseOrderInput
	>(`${basePath(workspaceId)}/${id}`, input);
	return res.purchaseOrder;
}

export async function sendPurchaseOrder(
	workspaceId: string,
	id: string,
): Promise<PurchaseOrderDetailDto> {
	const res = await http.post<
		{ purchaseOrder: PurchaseOrderDetailDto },
		object
	>(`${basePath(workspaceId)}/${id}/send`, {});
	return res.purchaseOrder;
}

export function deletePurchaseOrder(
	workspaceId: string,
	id: string,
): Promise<{ id: string }> {
	return http.delete<{ id: string }>(`${basePath(workspaceId)}/${id}`);
}

export async function fetchPurchaseOrderPdfBlob(
	workspaceId: string,
	id: string,
): Promise<Blob> {
	const res = await api.get<Blob>(`${basePath(workspaceId)}/${id}/pdf`, {
		responseType: "blob",
	});
	return res.data;
}

export async function uploadPoAttachment(
	workspaceId: string,
	file: File,
): Promise<{ mediaAssetId: string; fileName: string }> {
	const formData = new FormData();
	formData.append("file", file);
	const res = await http.post<
		{ attachment: { mediaAssetId: string; fileName: string } },
		FormData
	>(`${basePath(workspaceId)}/attachments`, formData, {
		headers: { "Content-Type": "multipart/form-data" },
	});
	return res.attachment;
}

export async function exportPurchaseOrdersCsv(
	workspaceId: string,
	input: ExportPurchaseOrdersCsvInput,
): Promise<Blob> {
	const res = await api.post<Blob>(
		`${basePath(workspaceId)}/export-csv`,
		input,
		{ responseType: "blob" },
	);
	return res.data;
}
