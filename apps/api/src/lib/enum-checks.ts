import type {
	AccountType as SharedAccountType,
	Role as SharedRole,
} from "@workspace/shared";
import type {
	AccountType as PrismaAccountType,
	Role as PrismaRole,
} from "../generated/prisma/enums";

type AssertEqual<A, B> = [A] extends [B]
	? [B] extends [A]
		? true
		: never
	: never;

const _accountTypeCheck: AssertEqual<SharedAccountType, PrismaAccountType> =
	true;
const _roleCheck: AssertEqual<SharedRole, PrismaRole> = true;

export { _accountTypeCheck, _roleCheck };
