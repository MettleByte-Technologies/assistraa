"use client";

import { type NavTabItem, NavTabs } from "@/components/nav-tabs";

const WORKSPACE_TABS: readonly NavTabItem[] = [
	{ label: "Workspace", href: "/workspace" },
];

export function WorkspacesTabs() {
	return (
		<NavTabs
			items={WORKSPACE_TABS}
			ariaLabel="Workspace navigation"
			layoutId="workspace-tabs-active"
		/>
	);
}
