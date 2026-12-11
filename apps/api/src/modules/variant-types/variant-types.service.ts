import type { CreateLookupInput, LookupListQuery } from "@workspace/shared";
import type { PrismaClient } from "../../generated/prisma/client";
import {
	createCatalogLookup,
	listCatalogLookups,
} from "../catalog/catalog-lookup";

export function listVariantTypes(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; query: LookupListQuery },
) {
	return listCatalogLookups(db, db.variantType, params);
}

export function createVariantType(
	db: PrismaClient,
	params: { userId: string; workspaceId: string; input: CreateLookupInput },
) {
	return createCatalogLookup(db, db.variantType, {
		...params,
		label: "Variant type",
	});
}
