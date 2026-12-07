import { z } from "zod";

export const accountTypeSchema = z.enum(["INDIVIDUAL", "ORGANIZATION"]);
export const roleSchema = z.enum(["SUPER_ADMIN", "ADMIN", "USER"]);

export const onboardingSchema = z
	.object({
		accountType: accountTypeSchema,
		firstName: z.string().trim().min(1).max(100),
		lastName: z.string().trim().min(1).max(100),
		jobRole: z.string().trim().min(1).max(100),
		industry: z.string().trim().min(1).max(100),
		organization: z
			.object({
				name: z.string().trim().min(1).max(150),
				websiteUrl: z.url().optional(),
			})
			.optional(),
		workspaceName: z.string().trim().min(1).max(150).optional(),
	})
	.refine(
		(data) =>
			data.accountType !== "ORGANIZATION" || Boolean(data.organization?.name),
		{
			message: "Organization details are required for ORGANIZATION accounts",
			path: ["organization", "name"],
		},
	);

export type OnboardingInput = z.infer<typeof onboardingSchema>;
