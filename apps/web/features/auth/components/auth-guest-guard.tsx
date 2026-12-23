"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { env } from "@/lib/env";
import { useUser } from "@/providers/user-provider";
import { hasSessionHint } from "../session-hint";

export function AuthGuestGuard({ children }: { children: React.ReactNode }) {
	const router = useRouter();
	const { user, isLoading } = useUser();

	useEffect(() => {
		if (!hasSessionHint()) {
			void fetch(`${env.NEXT_PUBLIC_API_URL}/health`, {
				method: "GET",
			}).catch(() => {});
		}
	}, []);

	useEffect(() => {
		if (isLoading || !user) return;
		router.replace(user.onboardingCompleted ? "/products" : "/onboarding");
	}, [user, isLoading, router]);

	if (user) {
		return (
			<div className="flex min-h-svh items-center justify-center bg-background p-6">
				<div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
			</div>
		);
	}

	return <>{children}</>;
}
