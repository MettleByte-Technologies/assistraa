"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useUser } from "@/providers/user-provider";

export function AuthGuestGuard({ children }: { children: React.ReactNode }) {
	const router = useRouter();
	const { user, isLoading } = useUser();

	useEffect(() => {
		if (isLoading || !user) return;
		router.replace(user.onboardingCompleted ? "/goals" : "/onboarding");
	}, [user, isLoading, router]);

	if (isLoading || user) {
		return (
			<div className="flex min-h-svh items-center justify-center bg-background p-6">
				<div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
			</div>
		);
	}

	return <>{children}</>;
}
