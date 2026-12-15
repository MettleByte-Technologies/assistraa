import type {
	AccountType as SharedAccountType,
	FulfillmentType as SharedFulfillmentType,
	ReportImportRowState as SharedReportImportRowState,
	ReportImportStatus as SharedReportImportStatus,
	ReportStatus as SharedReportStatus,
	Role as SharedRole,
	SalesChannel as SharedSalesChannel,
	WarehouseStatus as SharedWarehouseStatus,
} from "@workspace/shared";
import type {
	AccountType as PrismaAccountType,
	FulfillmentType as PrismaFulfillmentType,
	ReportImportRowState as PrismaReportImportRowState,
	ReportImportStatus as PrismaReportImportStatus,
	ReportStatus as PrismaReportStatus,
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
const _reportStatusCheck: AssertEqual<SharedReportStatus, PrismaReportStatus> =
	true;
const _reportImportStatusCheck: AssertEqual<
	SharedReportImportStatus,
	PrismaReportImportStatus
> = true;
const _reportImportRowStateCheck: AssertEqual<
	SharedReportImportRowState,
	PrismaReportImportRowState
> = true;

export {
	_accountTypeCheck,
	_fulfillmentTypeCheck,
	_reportImportRowStateCheck,
	_reportImportStatusCheck,
	_reportStatusCheck,
	_roleCheck,
	_salesChannelCheck,
	_warehouseStatusCheck,
};
