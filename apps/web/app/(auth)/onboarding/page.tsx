"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useCurrentUser } from "@/features/auth/hooks";
import { OnboardingForm } from "@/features/users/components/onboarding-form";

export default function OnboardingPage() {
	const router = useRouter();
	const { data: user, isLoading, isError } = useCurrentUser();

	useEffect(() => {
		if (isLoading) return;
		if (isError || !user) {
			router.replace("/login");
			return;
		}
		if (user.onboardingCompleted) {
			router.replace("/products");
		}
	}, [user, isLoading, isError, router]);

	if (isLoading || !user || user.onboardingCompleted) {
		return (
			<div className="flex min-h-svh items-center justify-center bg-background p-6">
				<div className="size-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
			</div>
		);
	}

	return (
		<div className="flex min-h-svh flex-col items-center justify-center gap-6 bg-background p-6 md:p-10">
			<div className="w-full max-w-lg">
				<OnboardingForm />
			</div>
		</div>
	);
}
