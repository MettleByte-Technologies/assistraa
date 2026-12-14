import type {
	AccountType as SharedAccountType,
	FulfillmentType as SharedFulfillmentType,
	Role as SharedRole,
	SalesChannel as SharedSalesChannel,
	WarehouseStatus as SharedWarehouseStatus,
} from "@workspace/shared";
import type {
	AccountType as PrismaAccountType,
	FulfillmentType as PrismaFulfillmentType,
	Role as PrismaRole,
	SalesChannel as PrismaSalesChannel,
	WarehouseStatus as PrismaWarehouseStatus,
} from "../generated/prisma/enums";

type AssertEqual<A, B> = [A] extends [B]
	? [B] extends [A]
		? true
		: never
	: never;

const _accountTypeCheck: AssertEqual<SharedAccountType, PrismaAccountType> =
	true;
const _roleCheck: AssertEqual<SharedRole, PrismaRole> = true;
const _warehouseStatusCheck: AssertEqual<
	SharedWarehouseStatus,
	PrismaWarehouseStatus
> = true;
const _salesChannelCheck: AssertEqual<SharedSalesChannel, PrismaSalesChannel> =
	true;
const _fulfillmentTypeCheck: AssertEqual<
	SharedFulfillmentType,
	PrismaFulfillmentType
> = true;

export {
	_accountTypeCheck,
	_fulfillmentTypeCheck,
	_roleCheck,
	_salesChannelCheck,
	_warehouseStatusCheck,
};
