import type { CreateLookupInput, LookupListQuery } from "@workspace/shared";
import type { PrismaClient } from "../../generated/prisma/client";
import {
	createCatalogLookup,
	listCatalogLookups,
} from "../catalog/catalog-lookup";

export function listBrands(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; query: LookupListQuery },
) {
	return listCatalogLookups(db, db.brand, params);
}

export function createBrand(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; input: CreateLookupInput },
) {
	return createCatalogLookup(db, db.brand, { ...params, label: "Brand" });
}
