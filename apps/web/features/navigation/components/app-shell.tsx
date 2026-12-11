"use client";

import { SidebarRightIcon } from "@assistra/icons";
import { useIsMutating } from "@tanstack/react-query";
import { Button } from "@workspace/ui/components/button";
import {
	Sheet,
	SheetContent,
	SheetTitle,
	SheetTrigger,
} from "@workspace/ui/components/sheet";
import { TooltipProvider } from "@workspace/ui/components/tooltip";
import { motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useCurrentUser } from "@/features/auth/hooks";
import { SWITCH_WORKSPACE_MUTATION_KEY } from "@/features/workspaces/hooks";
import { AppSidebar } from "./app-sidebar";

export function AppShell({ children }: { children: React.ReactNode }) {
	const router = useRouter();
	const { data: user, isLoading, isError } = useCurrentUser();
	const [collapsed, setCollapsed] = useState(false);
	const [mobileOpen, setMobileOpen] = useState(false);
	const isSwitchingWorkspace =
		useIsMutating({ mutationKey: SWITCH_WORKSPACE_MUTATION_KEY }) > 0;

	useEffect(() => {
		if (isLoading) return;
		if (isError || !user) {
			router.replace("/login");
			return;
		}
		if (!user.onboardingCompleted) {
			router.replace("/onboarding");
		}
	}, [user, isLoading, isError, router]);

	if (isLoading || !user || !user.onboardingCompleted) {
		return (
			<div className="flex min-h-svh items-center justify-center bg-background p-6">
				<div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
			</div>
		);
	}

	return (
		<TooltipProvider>
			<div className="flex h-svh w-full overflow-hidden bg-background">
				{/* Desktop Sidebar */}
				<div className="hidden h-full md:block">
					<AppSidebar
						user={user}
						collapsed={collapsed}
						onToggleCollapse={() => setCollapsed((prev) => !prev)}
					/>
				</div>

				{/* Main Column */}
				<div className="relative flex min-w-0 flex-1 flex-col overflow-hidden">
					{isSwitchingWorkspace ? (
						<div
							role="progressbar"
							aria-label="Switching workspace"
							className="pointer-events-none absolute inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-primary/15"
						>
							<motion.div
								className="h-full w-1/3 rounded-full bg-primary"
								initial={{ x: "-100%" }}
								animate={{ x: "400%" }}
								transition={{
									repeat: Number.POSITIVE_INFINITY,
									duration: 1,
									ease: "easeInOut",
								}}
							/>
						</div>
					) : null}
					{/* Mobile Header */}
					<header className="flex items-center justify-between border-b border-border bg-background px-5 py-3 md:hidden">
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
						<Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
							<SheetTrigger
								render={
									<Button
										type="button"
										variant="ghost"
										size="icon-sm"
										aria-label="Open navigation menu"
									/>
								}
							>
								<SidebarRightIcon className="size-6" />
							</SheetTrigger>
							<SheetContent side="left" className="w-[16.75rem] p-0">
								<SheetTitle className="sr-only">Navigation Menu</SheetTitle>
								<AppSidebar
									user={user}
									onNavigate={() => setMobileOpen(false)}
									className="w-full border-r-0"
								/>
							</SheetContent>
						</Sheet>
					</header>

					<main className="flex-1 overflow-y-auto p-6">{children}</main>
				</div>
			</div>
		</TooltipProvider>
	);
}
