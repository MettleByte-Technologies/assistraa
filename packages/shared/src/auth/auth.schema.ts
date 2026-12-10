import { z } from "zod";

const emailSchema = z.email("Please enter a valid email address.");

export const signupRequestSchema = z
	.object({
		email: emailSchema.optional(),
		inviteToken: z.string().min(1).optional(),
		password: z.string().min(8, "Password must be at least 8 characters long."),
		name: z
			.string()
			.trim()
			.min(1, "Please enter your name.")
			.max(100, "Name must be 100 characters or fewer."),
		termsAccepted: z.literal(true, {
			error: "You must accept the terms of service to sign up.",
		}),
	})
	.refine((data) => Boolean(data.inviteToken) || Boolean(data.email), {
		message: "Please enter a valid email address.",
		path: ["email"],
	});

export const signupSchema = z
	.object({
		email: emailSchema,
		password: z.string().min(8, "Password must be at least 8 characters long."),
		confirmPassword: z.string().min(1, "Please confirm your password."),
		termsAccepted: z.literal(true, {
			error: "You must accept the terms of service to sign up.",
		}),
	})
	.refine((data) => data.password === data.confirmPassword, {
		message: "Passwords do not match.",
		path: ["confirmPassword"],
	});

export const loginSchema = z.object({
	email: emailSchema,
	password: z.string().min(1, "Please enter your password."),
});

export const verifyOtpSchema = z.object({
	email: emailSchema,
	otp: z
		.string()
		.regex(/^\d{6}$/, "Please enter the 6-digit verification code."),
});

export const verifyTwoFactorOtpSchema = z.object({
	code: z
		.string()
		.regex(/^\d{6}$/, "Please enter the 6-digit verification code."),
});

export const resendOtpSchema = z.object({
	email: emailSchema,
});

export const forgotPasswordSchema = z.object({
	email: emailSchema,
});

export const resetPasswordSchema = z.object({
	token: z.string().min(1, "Reset token is required."),
	newPassword: z
		.string()
		.min(8, "Password must be at least 8 characters long."),
});

export type SignupRequestInput = z.infer<typeof signupRequestSchema>;
export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;
export type VerifyTwoFactorOtpInput = z.infer<typeof verifyTwoFactorOtpSchema>;
export type ResendOtpInput = z.infer<typeof resendOtpSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
