import { Suspense } from "react";
import { AuthGuestGuard } from "@/features/auth/components/auth-guest-guard";
import { SignupForm } from "@/features/auth/components/signup-form";

export default function SignupPage() {
	return (
		<AuthGuestGuard>
			<div className="flex min-h-svh flex-col items-center justify-center gap-6 bg-background p-6 md:p-10">
				<div className="w-full max-w-sm">
					<Suspense>
						<SignupForm />
					</Suspense>
				</div>
			</div>
		</AuthGuestGuard>
	);
}
