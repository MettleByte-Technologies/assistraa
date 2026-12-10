"use client";

import { PageHeader } from "@/components/page-header";
import { useCurrentUser } from "@/features/auth/hooks";
import { CreateWorkspaceDialog } from "@/features/workspaces/components/create-workspace-dialog";
import { WorkspacesList } from "@/features/workspaces/components/workspaces-list";
import { WorkspacesTabs } from "@/features/workspaces/components/workspaces-tabs";
import { useWorkspacesQuery } from "@/features/workspaces/hooks";

export default function WorkspacePage() {
	const { data: user } = useCurrentUser();
	const { data, isLoading } = useWorkspacesQuery();

	return (
		<div className="flex flex-col gap-6">
			<PageHeader title="Workspaces" />
			<div className="flex flex-col gap-5">
				<div className="flex flex-wrap items-center justify-between gap-4">
					<WorkspacesTabs />
					{data?.canCreateWorkspace ? <CreateWorkspaceDialog /> : null}
				</div>
				<WorkspacesList
					workspaces={data?.workspaces ?? []}
					isLoading={isLoading}
					activeWorkspaceId={user?.activeWorkspaceId ?? null}
				/>
			</div>
		</div>
	);
}
