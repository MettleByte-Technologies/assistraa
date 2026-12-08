import { z } from "zod";

export const signupRequestSchema = z.object({
	email: z.email(),
	password: z.string().min(8),
	name: z.string().trim().min(1).max(100),
	termsAccepted: z.literal(true, {
		error: "You must accept the terms of service to sign up.",
	}),
});

export const signupSchema = z
	.object({
		email: z.email(),
		password: z.string().min(8),
		confirmPassword: z.string(),
		termsAccepted: z.literal(true, {
			error: "You must accept the terms of service to sign up.",
		}),
	})
	.refine((data) => data.password === data.confirmPassword, {
		message: "Passwords do not match",
		path: ["confirmPassword"],
	});

export type SignupRequestInput = z.infer<typeof signupRequestSchema>;
export type SignupInput = z.infer<typeof signupSchema>;
