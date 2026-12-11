import { z } from "zod";

export const paginationQuerySchema = z.object({
	page: z.preprocess(
		(val) => (val === "" || val === undefined ? undefined : val),
		z.coerce.number().int().min(1).default(1),
	),
	pageSize: z.preprocess(
		(val) => (val === "" || val === undefined ? undefined : val),
		z.coerce.number().int().min(1).max(100).default(20),
	),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export interface Paginated<T> {
	items: T[];
	page: number;
	pageSize: number;
	total: number;
}
