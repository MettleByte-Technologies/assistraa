import type {
	CreateWarehouseInput,
	Paginated,
	UpdateWarehouseInput,
	WarehouseDto,
	WarehouseListQuery,
} from "@workspace/shared";
import { http } from "@/lib/axios";

function basePath(workspaceId: string): string {
	return `/api/workspaces/${workspaceId}/warehouses`;
}

export function listWarehouses(
	workspaceId: string,
	query: WarehouseListQuery,
): Promise<Paginated<WarehouseDto>> {
	return http.get<Paginated<WarehouseDto>>(basePath(workspaceId), {
		params: {
			page: query.page,
			pageSize: query.pageSize,
			sortBy: query.sortBy,
			sortOrder: query.sortOrder,
			...(query.search ? { search: query.search } : {}),
			...(query.status ? { status: query.status } : {}),
		},
	});
}

export async function getWarehouse(
	workspaceId: string,
	id: string,
): Promise<WarehouseDto> {
	const res = await http.get<{ warehouse: WarehouseDto }>(
		`${basePath(workspaceId)}/${id}`,
	);
	return res.warehouse;
}

export async function createWarehouse(
	workspaceId: string,
	input: CreateWarehouseInput,
): Promise<WarehouseDto> {
	const res = await http.post<
		{ warehouse: WarehouseDto },
		CreateWarehouseInput
	>(basePath(workspaceId), input);
	return res.warehouse;
}

export async function updateWarehouse(
	workspaceId: string,
	id: string,
	input: UpdateWarehouseInput,
): Promise<WarehouseDto> {
	const res = await http.patch<
		{ warehouse: WarehouseDto },
		UpdateWarehouseInput
	>(`${basePath(workspaceId)}/${id}`, input);
	return res.warehouse;
}

export function deleteWarehouse(
	workspaceId: string,
	id: string,
): Promise<{ id: string }> {
	return http.delete<{ id: string }>(`${basePath(workspaceId)}/${id}`);
}
