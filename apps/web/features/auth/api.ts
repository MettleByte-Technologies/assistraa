import type {
	ForgotPasswordInput,
	LoginInput,
	ResetPasswordInput,
	VerifyOtpInput,
	VerifyTwoFactorOtpInput,
} from "@workspace/shared";
import { authClient } from "@/lib/auth-client";
import { ApiError, http } from "@/lib/axios";
import { clearSessionHint } from "./session-hint";

export interface CurrentUser {
	id: string;
	name: string;
	email: string;
	emailVerified: boolean;
	image: string | null;
	role: "SUPER_ADMIN" | "ADMIN" | "USER" | null;
	activeWorkspaceId: string | null;
	onboardingCompleted: boolean;
	hasPendingInvite?: boolean;
	profile: {
		userId: string;
		accountType: "INDIVIDUAL" | "ORGANIZATION";
		firstName: string;
		lastName: string;
		jobRole: string;
		industry: string;
		orgId: string | null;
	} | null;
}

function unwrapAuthResult<T>(result: {
	data: T | null;
	error: { status?: number; message?: string; code?: string } | null;
}): T {
	if (result.error) {
		throw new ApiError(
			result.error.status ?? 400,
			result.error.message ?? "Authentication request failed",
			result.error.code,
		);
	}
	return result.data as T;
}

export async function fetchCurrentUser(): Promise<CurrentUser> {
	try {
		const data = await http.get<{ user: CurrentUser }>("/api/users/me");
		return data.user;
	} catch (error) {
		if (error instanceof ApiError && error.status === 401) {
			clearSessionHint();
		}
		throw error;
	}
}

export interface InvitationLookupResult {
	email: string;
	inviterName: string;
	organizationName: string | null;
	role: "SUPER_ADMIN" | "ADMIN" | "USER";
}

export async function lookupInvitation(
	token: string,
): Promise<InvitationLookupResult> {
	const data = await http.post<
		{ invitation: InvitationLookupResult },
		{ token: string }
	>("/api/invitations/lookup", { token });
	return data.invitation;
}

export async function signUpWithEmail(input: {
	email: string;
	password: string;
	termsAccepted: true;
	inviteToken?: string;
}) {
	const fallbackName = input.email.split("@")[0]?.trim() || "User";
	const res = await authClient.signUp.email({
		email: input.email,
		password: input.password,
		name: fallbackName,
		termsAccepted: input.termsAccepted,
		...(input.inviteToken ? { inviteToken: input.inviteToken } : {}),
	} as Parameters<typeof authClient.signUp.email>[0] & {
		termsAccepted: boolean;
		inviteToken?: string;
	});
	return unwrapAuthResult(res);
}

export async function verifySignupOtp(input: VerifyOtpInput) {
	const res = await authClient.emailOtp.verifyEmail({
		email: input.email,
		otp: input.otp,
	});
	return unwrapAuthResult(res);
}

export async function resendSignupOtp(email: string) {
	const res = await authClient.emailOtp.sendVerificationOtp({
		email,
		type: "email-verification",
	});
	return unwrapAuthResult(res);
}

export async function loginWithPassword(input: LoginInput) {
	const res = await authClient.signIn.email({
		email: input.email,
		password: input.password,
	});
	return unwrapAuthResult(res);
}

export async function verifyLoginOtp(input: VerifyTwoFactorOtpInput) {
	const res = await authClient.twoFactor.verifyOtp({
		code: input.code,
	});
	return unwrapAuthResult(res);
}

export async function resendLoginOtp() {
	const res = await authClient.twoFactor.sendOtp();
	return unwrapAuthResult(res);
}

export async function requestPasswordReset(input: ForgotPasswordInput) {
	const res = await authClient.requestPasswordReset({
		email: input.email,
	});
	return unwrapAuthResult(res);
}

export async function resetPassword(input: ResetPasswordInput) {
	const res = await authClient.resetPassword({
		token: input.token,
		newPassword: input.newPassword,
	});
	return unwrapAuthResult(res);
}

export async function logout() {
	const res = await authClient.signOut();
	return unwrapAuthResult(res);
}
