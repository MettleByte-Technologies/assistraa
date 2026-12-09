import type { OnboardingInput } from "@workspace/shared";
import type { CurrentUser } from "@/features/auth/api";
import { http } from "@/lib/axios";

export interface OnboardingResponse {
	profile: NonNullable<CurrentUser["profile"]>;
	workspaceId: string;
	organizationId: string | null;
}

export async function submitOnboarding(
	input: OnboardingInput,
): Promise<OnboardingResponse> {
	return http.post<OnboardingResponse, OnboardingInput>(
		"/api/users/onboarding",
		input,
	);
}
