"use client";

import { PageHeader } from "@/components/page-header";
import { UsersTable } from "@/features/users/components/users-table";

export default function UsersPage() {
	return (
		<div className="flex flex-col gap-6">
			<PageHeader title="Users" />
			<UsersTable />
		</div>
	);
}
