import type { CreateLookupInput, LookupListQuery } from "@workspace/shared";
import type { PrismaClient } from "../../generated/prisma/client";
import {
	createCatalogLookup,
	listCatalogLookups,
} from "../catalog/catalog-lookup";

export function listProductCategories(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; query: LookupListQuery },
) {
	return listCatalogLookups(db, db.productCategory, params);
}

export function createProductCategory(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; input: CreateLookupInput },
) {
	return createCatalogLookup(db, db.productCategory, {
		...params,
		label: "Product category",
	});
}
