import type {
	BulkDeleteProductsInput,
	CreateProductInput,
	MediaAssetDto,
	Paginated,
	ProductDetailDto,
	ProductListItemDto,
	ProductListQuery,
	SkuListItemDto,
	SkuListQuery,
	UpdateProductInput,
} from "@workspace/shared";
import { http } from "@/lib/axios";

function basePath(workspaceId: string): string {
	return `/api/workspaces/${workspaceId}/products`;
}

export function listProducts(
	workspaceId: string,
	query: ProductListQuery,
): Promise<Paginated<ProductListItemDto>> {
	return http.get<Paginated<ProductListItemDto>>(basePath(workspaceId), {
		params: {
			page: query.page,
			pageSize: query.pageSize,
			sortBy: query.sortBy,
			sortDir: query.sortDir,
			...(query.search ? { search: query.search } : {}),
			...(query.status ? { status: query.status } : {}),
			...(query.brandId ? { brandId: query.brandId } : {}),
			...(query.sku ? { sku: query.sku } : {}),
			...(query.fulfillment ? { fulfillment: query.fulfillment } : {}),
		},
	});
}

export async function getProduct(
	workspaceId: string,
	id: string,
): Promise<ProductDetailDto> {
	const res = await http.get<{ product: ProductDetailDto }>(
		`${basePath(workspaceId)}/${id}`,
	);
	return res.product;
}

export async function createProduct(
	workspaceId: string,
	input: CreateProductInput,
): Promise<ProductDetailDto> {
	const res = await http.post<
		{ product: ProductDetailDto },
		CreateProductInput
	>(basePath(workspaceId), input);
	return res.product;
}

export async function updateProduct(
	workspaceId: string,
	id: string,
	input: UpdateProductInput,
): Promise<ProductDetailDto> {
	const res = await http.patch<
		{ product: ProductDetailDto },
		UpdateProductInput
	>(`${basePath(workspaceId)}/${id}`, input);
	return res.product;
}

export function deleteProduct(
	workspaceId: string,
	id: string,
): Promise<{ id: string }> {
	return http.delete<{ id: string }>(`${basePath(workspaceId)}/${id}`);
}

export function bulkDeleteProducts(
	workspaceId: string,
	input: BulkDeleteProductsInput,
): Promise<{ deletedCount: number }> {
	return http.post<{ deletedCount: number }, BulkDeleteProductsInput>(
		`${basePath(workspaceId)}/bulk/delete`,
		input,
	);
}

export async function copyProduct(
	workspaceId: string,
	id: string,
): Promise<ProductDetailDto> {
	const res = await http.post<{ product: ProductDetailDto }>(
		`${basePath(workspaceId)}/${id}/copy`,
	);
	return res.product;
}

export async function listProductSkus(
	workspaceId: string,
	query?: Partial<SkuListQuery>,
): Promise<SkuListItemDto[]> {
	const res = await http.get<{ skus: SkuListItemDto[] }>(
		`${basePath(workspaceId)}/skus`,
		{
			params: {
				...(query?.search ? { search: query.search } : {}),
				...(query?.limit !== undefined ? { limit: query.limit } : {}),
			},
		},
	);
	return res.skus;
}

export async function uploadMediaAsset(
	workspaceId: string,
	file: File,
	onProgress?: (percent: number) => void,
): Promise<MediaAssetDto> {
	const formData = new FormData();
	formData.append("file", file);

	const res = await http.post<{ asset: MediaAssetDto }, FormData>(
		`/api/workspaces/${workspaceId}/media`,
		formData,
		{
			headers: { "Content-Type": "multipart/form-data" },
			onUploadProgress: (event) => {
				if (onProgress && event.total) {
					onProgress(Math.round((event.loaded * 100) / event.total));
				}
			},
		},
	);
	return res.asset;
}
