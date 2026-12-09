import { z } from "zod";
import { INDUSTRIES, JOB_ROLES } from "./users.constants";

const industryValues = INDUSTRIES.map((item) => item.value) as [
	(typeof INDUSTRIES)[number]["value"],
	...(typeof INDUSTRIES)[number]["value"][],
];

const jobRoleValues = JOB_ROLES.map((item) => item.value) as [
	(typeof JOB_ROLES)[number]["value"],
	...(typeof JOB_ROLES)[number]["value"][],
];

const httpUrlSchema = z
	.string()
	.trim()
	.min(1, "Please enter your company website URL.")
	.pipe(
		z
			.url("Please enter a valid website URL (e.g., https://acme.com).")
			.refine(
				(val) => {
					try {
						const parsed = new URL(val);
						return parsed.protocol === "http:" || parsed.protocol === "https:";
					} catch {
						return false;
					}
				},
				{
					message:
						"Website URL must start with http:// or https:// (e.g., https://acme.com).",
				},
			),
	);

const baseProfileFields = {
	firstName: z
		.string()
		.trim()
		.min(1, "Please enter your first name.")
		.max(100, "First name must be 100 characters or fewer."),
	lastName: z
		.string()
		.trim()
		.min(1, "Please enter your last name.")
		.max(100, "Last name must be 100 characters or fewer."),
	jobRole: z.enum(jobRoleValues, {
		error: "Please select your role.",
	}),
	industry: z.enum(industryValues, {
		error: "Please select your industry.",
	}),
};

export const onboardingSchema = z.discriminatedUnion("accountType", [
	z.object({
		accountType: z.literal("INDIVIDUAL"),
		...baseProfileFields,
	}),
	z.object({
		accountType: z.literal("ORGANIZATION"),
		...baseProfileFields,
		organizationName: z
			.string()
			.trim()
			.min(1, "Please enter your company name.")
			.max(150, "Company name must be 150 characters or fewer."),
		organizationWebsiteUrl: httpUrlSchema,
	}),
]);

export type OnboardingInput = z.infer<typeof onboardingSchema>;
