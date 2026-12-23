"use client";

import {
	ArrowDownIcon,
	ArrowUp1Icon,
	LogoutIcon,
	SidebarLeftIcon,
	SidebarRightIcon,
	TickCircleIcon,
} from "@assistra/icons";
import { IconLoader2 } from "@tabler/icons-react";
import {
	getVisibleNavTree,
	type NavNode,
	POPOVER_NAVIGATION,
	SIDEBAR_NAVIGATION,
} from "@workspace/shared";
import {
	Avatar,
	AvatarFallback,
	AvatarImage,
} from "@workspace/ui/components/avatar";
import { Button } from "@workspace/ui/components/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@workspace/ui/components/popover";
import { Separator } from "@workspace/ui/components/separator";
import { Skeleton } from "@workspace/ui/components/skeleton";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@workspace/ui/components/tooltip";
import { cn } from "@workspace/ui/lib/utils";
import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import type { CurrentUser } from "@/features/auth/api";
import { useLogoutMutation } from "@/features/auth/hooks";
import { NAV_META, type NavIcon } from "@/features/navigation/nav-registry";
import {
	useSwitchWorkspaceMutation,
	useWorkspacesQuery,
} from "@/features/workspaces/hooks";

interface AppSidebarProps {
	user: CurrentUser;
	collapsed?: boolean;
	onToggleCollapse?: () => void;
	onNavigate?: () => void;
	className?: string;
}

function getInitials(user: CurrentUser): string {
	const first = user.profile?.firstName?.trim()?.[0] ?? "";
	const last = user.profile?.lastName?.trim()?.[0] ?? "";
	const combined = `${first}${last}`.toUpperCase();
	if (combined) return combined;
	return (user.name?.trim()?.[0] ?? user.email?.[0] ?? "U").toUpperCase();
}

function getDisplayName(user: CurrentUser): string {
	const full = [user.profile?.firstName, user.profile?.lastName]
		.filter(Boolean)
		.join(" ")
		.trim();
	return full || user.name || user.email;
}

function getWorkspaceInitials(name: string): string {
	const words = name.trim().split(/\s+/).filter(Boolean);
	if (words.length >= 2) {
		return `${words[0]?.[0] ?? ""}${words[1]?.[0] ?? ""}`.toUpperCase();
	}
	return name.trim().slice(0, 2).toUpperCase() || "WS";
}

function isRouteActive(pathname: string, href?: string): boolean {
	if (!href) return false;
	return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Line icons paint each path's fill before its stroke, so filling every path
 * directly hides inner lines under the outer shape's fill. When active we stack
 * a fill-only copy underneath the normal stroke-only copy: yellow fill plus the
 * complete outline.
 */
function NavItemIcon({
	icon: Icon,
	active,
	className,
}: {
	icon: NavIcon;
	active: boolean;
	className?: string;
}) {
	if (!active) {
		return <Icon className={cn("shrink-0", className)} />;
	}

	return (
		<span className={cn("relative inline-flex shrink-0", className)}>
			<Icon className="absolute inset-0 size-full fill-secondary text-transparent" />
			<Icon className="relative size-full text-sidebar-primary" />
		</span>
	);
}

function NavItemLink({
	node,
	collapsed,
	isNested = false,
	onNavigate,
}: {
	node: NavNode;
	collapsed: boolean;
	isNested?: boolean;
	onNavigate?: () => void;
}) {
	const pathname = usePathname();
	const meta = NAV_META[node.key];
	const href = meta?.href ?? "#";
	const Icon = meta?.icon;
	const hasChildren = Boolean(node.children && node.children.length > 0);
	const childActive = Boolean(
		node.children?.some((child) =>
			isRouteActive(pathname, NAV_META[child.key]?.href),
		),
	);
	const active = isRouteActive(pathname, meta?.href);
	const [open, setOpen] = useState(childActive || active);

	if (collapsed) {
		if (hasChildren && node.children) {
			return (
				<Popover>
					<PopoverTrigger
						render={
							<button
								type="button"
								aria-label={node.label}
								className={cn(
									"flex h-11 w-full items-center justify-center rounded-lg px-3 transition-colors",
									active || childActive
										? "bg-sidebar-accent text-sidebar-accent-foreground"
										: "text-sidebar-foreground/75 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
								)}
							/>
						}
					>
						{Icon ? (
							<NavItemIcon
								icon={Icon}
								active={active || childActive}
								className="size-6"
							/>
						) : null}
					</PopoverTrigger>
					<PopoverContent
						side="right"
						align="start"
						sideOffset={8}
						className="w-52 gap-1 p-1.5"
					>
						<Link
							href={href}
							onClick={onNavigate}
							aria-current={active ? "page" : undefined}
							className={cn(
								"flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
								active
									? "bg-sidebar-accent text-sidebar-accent-foreground"
									: "text-popover-foreground/80 hover:bg-accent/50 hover:text-popover-foreground",
							)}
						>
							{Icon ? <Icon className="size-4 shrink-0" /> : null}
							<span className="truncate">{node.label}</span>
						</Link>
						<Separator className="my-1" />
						{node.children.map((child) => {
							const childMeta = NAV_META[child.key];
							const ChildIcon = childMeta?.icon;
							const isChildActive = isRouteActive(pathname, childMeta?.href);
							return (
								<Link
									key={child.key}
									href={childMeta?.href ?? "#"}
									onClick={onNavigate}
									aria-current={isChildActive ? "page" : undefined}
									className={cn(
										"flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
										isChildActive
											? "bg-sidebar-accent text-sidebar-accent-foreground"
											: "text-popover-foreground/75 hover:bg-accent/50 hover:text-popover-foreground",
									)}
								>
									{ChildIcon ? <ChildIcon className="size-4 shrink-0" /> : null}
									<span className="truncate">{child.label}</span>
								</Link>
							);
						})}
					</PopoverContent>
				</Popover>
			);
		}

		return (
			<Tooltip>
				<TooltipTrigger
					render={
						<Link
							href={href}
							onClick={onNavigate}
							aria-current={active ? "page" : undefined}
							className={cn(
								"flex h-11 items-center justify-center rounded-lg px-3 transition-colors",
								active
									? "bg-sidebar-accent text-sidebar-accent-foreground"
									: "text-sidebar-foreground/75 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
							)}
						/>
					}
				>
					{Icon ? (
						<NavItemIcon icon={Icon} active={active} className="size-6" />
					) : null}
				</TooltipTrigger>
				<TooltipContent side="right">{node.label}</TooltipContent>
			</Tooltip>
		);
	}

	if (hasChildren && node.children) {
		return (
			<div>
				<div
					className={cn(
						"flex h-11 items-center justify-between gap-2 rounded-lg px-3 transition-colors",
						active
							? "bg-sidebar-accent text-sidebar-accent-foreground"
							: childActive
								? "text-sidebar-foreground hover:bg-sidebar-accent/50"
								: "text-sidebar-foreground/75 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
					)}
				>
					<Link
						href={href}
						onClick={onNavigate}
						aria-current={active ? "page" : undefined}
						className="flex min-w-0 flex-1 items-center gap-3 py-2 text-base font-medium"
					>
						{Icon ? (
							<NavItemIcon icon={Icon} active={active} className="size-6" />
						) : null}
						<span className="truncate">{node.label}</span>
					</Link>
					<button
						type="button"
						aria-expanded={open}
						aria-label={`Toggle ${node.label}`}
						onClick={() => setOpen((prev) => !prev)}
						className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
					>
						{open ? (
							<ArrowUp1Icon className="size-4" />
						) : (
							<ArrowDownIcon className="size-4" />
						)}
					</button>
				</div>

				<AnimatePresence initial={false}>
					{open ? (
						<motion.div
							initial={{ opacity: 0, height: 0 }}
							animate={{ opacity: 1, height: "auto" }}
							exit={{ opacity: 0, height: 0 }}
							transition={{ duration: 0.2, ease: "easeInOut" }}
							className="overflow-hidden"
						>
							<div className="mt-1.5 ml-5 flex flex-col gap-1 border-l border-sidebar-border pl-3">
								{node.children.map((child) => (
									<NavItemLink
										key={child.key}
										node={child}
										collapsed={false}
										isNested
										onNavigate={onNavigate}
									/>
								))}
							</div>
						</motion.div>
					) : null}
				</AnimatePresence>
			</div>
		);
	}

	return (
		<Link
			href={href}
			onClick={onNavigate}
			aria-current={active ? "page" : undefined}
			className={cn(
				"flex items-center gap-3 rounded-lg px-3 font-medium transition-colors",
				isNested ? "h-10 text-[0.9375rem]" : "h-11 text-base",
				active
					? "bg-sidebar-accent text-sidebar-accent-foreground"
					: "text-sidebar-foreground/75 hover:bg-sidebar-accent/50 hover:text-sidebar-foreground",
			)}
		>
			{Icon ? (
				<NavItemIcon
					icon={Icon}
					active={active}
					className={isNested ? "size-5" : "size-6"}
				/>
			) : null}
			<span className="truncate">{node.label}</span>
		</Link>
	);
}

function NavGroup({
	group,
	collapsed,
	onNavigate,
}: {
	group: NavNode;
	collapsed: boolean;
	onNavigate?: () => void;
}) {
	const [open, setOpen] = useState(true);
	const children = group.children ?? [];

	if (collapsed) {
		return (
			<div className="flex flex-col gap-1.5">
				{children.map((item) => (
					<NavItemLink
						key={item.key}
						node={item}
						collapsed
						onNavigate={onNavigate}
					/>
				))}
			</div>
		);
	}

	return (
		<div>
			<button
				type="button"
				aria-expanded={open}
				onClick={() => setOpen((prev) => !prev)}
				className="flex w-full items-center justify-between text-left outline-none"
			>
				<span className="text-[0.8125rem] font-semibold uppercase tracking-wide text-muted-foreground">
					{group.label}
				</span>
				{open ? (
					<ArrowUp1Icon className="size-4 shrink-0 text-muted-foreground" />
				) : (
					<ArrowDownIcon className="size-4 shrink-0 text-muted-foreground" />
				)}
			</button>
			<AnimatePresence initial={false}>
				{open ? (
					<motion.div
						initial={{ opacity: 0, height: 0 }}
						animate={{ opacity: 1, height: "auto" }}
						exit={{ opacity: 0, height: 0 }}
						transition={{ duration: 0.2, ease: "easeInOut" }}
						className="overflow-hidden"
					>
						<div className="mt-3 flex flex-col gap-1.5">
							{children.map((item) => (
								<NavItemLink
									key={item.key}
									node={item}
									collapsed={false}
									onNavigate={onNavigate}
								/>
							))}
						</div>
					</motion.div>
				) : null}
			</AnimatePresence>
		</div>
	);
}

export function AppSidebar({
	user,
	collapsed = false,
	onToggleCollapse,
	onNavigate,
	className,
}: AppSidebarProps) {
	const router = useRouter();
	const logoutMutation = useLogoutMutation();
	const [popoverOpen, setPopoverOpen] = useState(false);
	const [switchingWorkspaceId, setSwitchingWorkspaceId] = useState<
		string | null
	>(null);
	const { data: workspacesData, isLoading: isWorkspacesLoading } =
		useWorkspacesQuery();
	const workspaces = workspacesData?.workspaces;
	const switchWorkspaceMutation = useSwitchWorkspaceMutation();
	const accountType = user.profile?.accountType;

	const sidebarNodes = getVisibleNavTree([], accountType, SIDEBAR_NAVIGATION);
	const popoverGroup = getVisibleNavTree([], accountType, [
		POPOVER_NAVIGATION,
	])[0];
	const popoverItems = (popoverGroup?.children ?? []).filter(
		(item) => item.key !== "popover.users" || user.role !== "USER",
	);

	const displayName = getDisplayName(user);
	const initials = getInitials(user);
	const activeWorkspaceId = user.activeWorkspaceId ?? workspaces?.[0]?.id;

	const handleSwitchWorkspace = async (workspaceId: string) => {
		if (
			workspaceId === activeWorkspaceId ||
			switchWorkspaceMutation.isPending
		) {
			setPopoverOpen(false);
			return;
		}
		setSwitchingWorkspaceId(workspaceId);
		try {
			await switchWorkspaceMutation.mutateAsync(workspaceId);
			setPopoverOpen(false);
		} finally {
			setSwitchingWorkspaceId(null);
		}
	};

	const handleLogout = async () => {
		setPopoverOpen(false);
		try {
			await logoutMutation.mutateAsync();
		} finally {
			router.replace("/login");
		}
	};

	return (
		<aside
			className={cn(
				"flex h-full shrink-0 flex-col border-r border-sidebar-border bg-sidebar p-5 transition-[width] duration-200",
				collapsed ? "w-[5.25rem]" : "w-[16.75rem]",
				className,
			)}
		>
			{/* Header Section */}
			<div
				className={cn(
					"flex shrink-0 items-center",
					collapsed ? "justify-center" : "justify-between",
				)}
			>
				{!collapsed ? (
					<Link href="/goals" className="flex items-center">
						<Image
							src="/green_logo_name.svg"
							alt="Assistra"
							width={125}
							height={25}
							priority
							className="dark:hidden"
						/>
						<Image
							src="/white_logo_name.svg"
							alt="Assistra"
							width={125}
							height={25}
							priority
							className="hidden dark:block"
						/>
					</Link>
				) : null}

				{onToggleCollapse ? (
					<Button
						type="button"
						variant="ghost"
						size="icon-sm"
						onClick={onToggleCollapse}
						aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
						className="text-sidebar-foreground/75 hover:text-sidebar-foreground"
					>
						{collapsed ? (
							<SidebarRightIcon className="size-6" />
						) : (
							<SidebarLeftIcon className="size-6" />
						)}
					</Button>
				) : null}
			</div>

			{/* Navigation Section */}
			<nav
				aria-label="Sidebar navigation"
				className="mt-5 flex flex-1 flex-col gap-5 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
			>
				{sidebarNodes.map((node) =>
					node.children && node.children.length > 0 ? (
						<NavGroup
							key={node.key}
							group={node}
							collapsed={collapsed}
							onNavigate={onNavigate}
						/>
					) : (
						<NavItemLink
							key={node.key}
							node={node}
							collapsed={collapsed}
							onNavigate={onNavigate}
						/>
					),
				)}
			</nav>

			{/* Bottom User Profile Popover */}
			<div className="mt-3 shrink-0 pt-2">
				<Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
					<PopoverTrigger
						render={
							<button
								type="button"
								className={cn(
									"flex w-full items-center rounded-lg p-2 text-left transition-colors hover:bg-sidebar-accent/50",
									collapsed ? "justify-center" : "gap-3",
								)}
							/>
						}
					>
						<Avatar>
							{user.image ? (
								<AvatarImage src={user.image} alt={displayName} />
							) : null}
							<AvatarFallback className="bg-primary/10 font-medium text-primary">
								{initials}
							</AvatarFallback>
						</Avatar>
						{!collapsed ? (
							<div className="min-w-0 flex-1">
								<p className="truncate text-sm font-medium text-sidebar-foreground">
									{displayName}
								</p>
								<p className="truncate text-xs text-muted-foreground">
									{user.email}
								</p>
							</div>
						) : null}
					</PopoverTrigger>
					<PopoverContent
						side={collapsed ? "right" : "top"}
						align="start"
						sideOffset={8}
						className="w-72 gap-2 p-2"
					>
						{/* Workspace Switcher List */}
						<div className="flex max-h-56 flex-col gap-1 overflow-y-auto">
							{isWorkspacesLoading ? (
								<div className="flex flex-col gap-1.5 p-1">
									<div className="flex items-center gap-3 px-1 py-1">
										<Skeleton className="size-9 shrink-0 rounded-lg" />
										<div className="flex flex-1 flex-col gap-1.5">
											<Skeleton className="h-3.5 w-28" />
											<Skeleton className="h-3 w-16" />
										</div>
									</div>
									<div className="flex items-center gap-3 px-1 py-1">
										<Skeleton className="size-9 shrink-0 rounded-lg" />
										<div className="flex flex-1 flex-col gap-1.5">
											<Skeleton className="h-3.5 w-24" />
											<Skeleton className="h-3 w-14" />
										</div>
									</div>
								</div>
							) : (
								(workspaces ?? []).map((ws) => {
									const isActive = ws.id === activeWorkspaceId;
									const isSwitchingThis = switchingWorkspaceId === ws.id;
									const isAnySwitching = switchWorkspaceMutation.isPending;
									return (
										<button
											key={ws.id}
											type="button"
											onClick={() => void handleSwitchWorkspace(ws.id)}
											disabled={isAnySwitching}
											className={cn(
												"flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-all",
												isActive || isSwitchingThis
													? "bg-accent/60 text-accent-foreground"
													: "text-popover-foreground hover:bg-accent/50",
												isAnySwitching && !isSwitchingThis && "opacity-55",
											)}
										>
											<Avatar
												className={cn(
													"size-9 shrink-0 rounded-lg",
													(isActive || isSwitchingThis) &&
														"ring-2 ring-primary ring-offset-1 ring-offset-popover",
												)}
											>
												<AvatarFallback className="rounded-lg bg-muted text-xs font-semibold text-foreground">
													{getWorkspaceInitials(ws.name)}
												</AvatarFallback>
											</Avatar>
											<div className="min-w-0 flex-1">
												<p className="truncate text-sm font-medium">
													{ws.name}
												</p>
												<p className="truncate text-xs text-muted-foreground">
													{isSwitchingThis
														? "Switching workspace..."
														: `${ws.memberCount} ${ws.memberCount === 1 ? "member" : "members"}`}
												</p>
											</div>
											{isSwitchingThis ? (
												<IconLoader2 className="size-4 shrink-0 animate-spin text-primary" />
											) : isActive ? (
												<TickCircleIcon className="size-5 shrink-0 text-primary" />
											) : null}
										</button>
									);
								})
							)}
						</div>
						<Separator />
						<div className="flex flex-col gap-1">
							{popoverItems.map((item) => {
								const meta = NAV_META[item.key];
								const Icon = meta?.icon;
								return (
									<Link
										key={item.key}
										href={meta?.href ?? "#"}
										onClick={() => {
											setPopoverOpen(false);
											onNavigate?.();
										}}
										className="flex items-center gap-3 rounded-lg px-2 py-2 text-sm font-medium text-popover-foreground/80 transition-colors hover:bg-accent/50 hover:text-popover-foreground"
									>
										{Icon ? <Icon className="size-5 shrink-0" /> : null}
										<span className="truncate">{item.label}</span>
									</Link>
								);
							})}
						</div>
						<Separator />
						<Button
							type="button"
							variant="ghost"
							onClick={handleLogout}
							disabled={logoutMutation.isPending}
							className="w-full justify-start gap-3 px-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
						>
							<LogoutIcon data-icon="inline-start" className="size-5" />
							<span>
								{logoutMutation.isPending ? "Logging out..." : "Logout"}
							</span>
						</Button>
					</PopoverContent>
				</Popover>
			</div>
		</aside>
	);
}
