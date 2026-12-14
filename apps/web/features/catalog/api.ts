import type {
	CreateLookupInput,
	LookupItem,
	LookupListQuery,
} from "@workspace/shared";
import { http } from "@/lib/axios";

function buildLookupApi(resource: string) {
	const path = (workspaceId: string) =>
		`/api/workspaces/${workspaceId}/${resource}`;

	return {
		async list(
			workspaceId: string,
			query?: Partial<LookupListQuery>,
		): Promise<LookupItem[]> {
			const res = await http.get<{ items: LookupItem[] }>(path(workspaceId), {
				params: {
					...(query?.search ? { search: query.search } : {}),
					...(query?.limit !== undefined ? { limit: query.limit } : {}),
				},
			});
			return res.items;
		},
		async create(
			workspaceId: string,
			input: CreateLookupInput,
		): Promise<LookupItem> {
			const res = await http.post<{ item: LookupItem }, CreateLookupInput>(
				path(workspaceId),
				input,
			);
			return res.item;
		},
	};
}

const brandsApi = buildLookupApi("brands");
const productCategoriesApi = buildLookupApi("product-categories");
const variantTypesApi = buildLookupApi("variant-types");

export const listBrands = brandsApi.list;
export const createBrand = brandsApi.create;

export const listProductCategories = productCategoriesApi.list;
export const createProductCategory = productCategoriesApi.create;

export const listVariantTypes = variantTypesApi.list;
export const createVariantType = variantTypesApi.create;
