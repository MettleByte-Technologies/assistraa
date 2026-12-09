"use client";

import {
	ArrowDownIcon,
	ArrowUp1Icon,
	LogoutIcon,
	SidebarLeftIcon,
	SidebarRightIcon,
} from "@assistra/icons";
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
	Collapsible,
	CollapsibleTrigger,
} from "@workspace/ui/components/collapsible";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@workspace/ui/components/popover";
import { Separator } from "@workspace/ui/components/separator";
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
import { NAV_META } from "@/features/navigation/nav-registry";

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

function isRouteActive(pathname: string, href?: string): boolean {
	if (!href) return false;
	return pathname === href || pathname.startsWith(`${href}/`);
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

	const linkContent = (
		<Link
			href={href}
			onClick={onNavigate}
			aria-current={active ? "page" : undefined}
			className={cn(
				"flex h-[45px] items-center rounded-[10px] p-3 text-[16px] font-medium transition-colors",
				collapsed ? "justify-center" : "gap-3",
				isNested && !collapsed && "pl-6 text-[15px]",
				active
					? "bg-[#EAF1F2] text-primary"
					: "text-neutral-600 hover:bg-muted/60 hover:text-foreground",
			)}
		>
			{Icon ? (
				<Icon
					className={cn(
						"size-6 shrink-0",
						active && "text-primary [&_path]:fill-[#FAC858]/40",
					)}
				/>
			) : null}
			{!collapsed ? <span className="truncate">{node.label}</span> : null}
		</Link>
	);

	if (collapsed) {
		return (
			<Tooltip>
				<TooltipTrigger render={linkContent} />
				<TooltipContent side="right">{node.label}</TooltipContent>
			</Tooltip>
		);
	}

	if (hasChildren && node.children) {
		return (
			<Collapsible open={open} onOpenChange={setOpen}>
				<div className="flex items-center gap-1">
					<div className="min-w-0 flex-1">{linkContent}</div>
					<CollapsibleTrigger
						render={
							<Button
								type="button"
								variant="ghost"
								size="icon-sm"
								aria-label={`Toggle ${node.label}`}
								className="shrink-0 text-neutral-500"
							/>
						}
					>
						{open ? (
							<ArrowUp1Icon className="size-4" />
						) : (
							<ArrowDownIcon className="size-4" />
						)}
					</CollapsibleTrigger>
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
							<div className="mt-2 flex flex-col gap-2 pl-4">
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
			</Collapsible>
		);
	}

	return linkContent;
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
			<div className="flex flex-col gap-5">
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
				<span className="text-[13px] font-semibold uppercase tracking-wide text-neutral-500">
					{group.label}
				</span>
				{open ? (
					<ArrowUp1Icon className="size-4 shrink-0 text-neutral-500" />
				) : (
					<ArrowDownIcon className="size-4 shrink-0 text-neutral-500" />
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
						<div className="mt-[18px] flex flex-col gap-5">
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
	const accountType = user.profile?.accountType;

	const sidebarNodes = getVisibleNavTree([], accountType, SIDEBAR_NAVIGATION);
	const popoverGroup = getVisibleNavTree([], accountType, [
		POPOVER_NAVIGATION,
	])[0];
	const popoverItems = popoverGroup?.children ?? [];

	const displayName = getDisplayName(user);
	const initials = getInitials(user);

	const handleLogout = async () => {
		await logoutMutation.mutateAsync();
		router.replace("/login");
	};

	return (
		<aside
			className={cn(
				"flex h-full shrink-0 flex-col border-r border-sidebar-border bg-sidebar p-5 transition-[width] duration-200",
				collapsed ? "w-[85px]" : "w-[268px]",
				className,
			)}
		>
			{/* Header Section */}
			<div
				className={cn(
					"flex items-center",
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
						className="text-neutral-600 hover:text-foreground"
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
				className="mt-5 flex flex-1 flex-col gap-6 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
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
			<div className="mt-3 pt-2">
				<Popover>
					<PopoverTrigger
						render={
							<button
								type="button"
								className={cn(
									"flex w-full items-center rounded-[10px] p-2 text-left transition-colors hover:bg-muted/60",
									collapsed ? "justify-center" : "gap-3",
								)}
							/>
						}
					>
						<Avatar>
							{user.image ? (
								<AvatarImage src={user.image} alt={displayName} />
							) : null}
							<AvatarFallback>{initials}</AvatarFallback>
						</Avatar>
						{!collapsed ? (
							<div className="min-w-0 flex-1">
								<p className="truncate text-sm font-medium text-foreground">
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
						className="w-60 gap-2 p-2"
					>
						<div className="px-2 py-1.5">
							<p className="truncate text-sm font-medium text-foreground">
								{displayName}
							</p>
							<p className="truncate text-xs text-muted-foreground">
								{user.email}
							</p>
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
										onClick={onNavigate}
										className="flex items-center gap-3 rounded-lg px-2 py-2 text-sm font-medium text-neutral-700 transition-colors hover:bg-muted/70 hover:text-foreground"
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
