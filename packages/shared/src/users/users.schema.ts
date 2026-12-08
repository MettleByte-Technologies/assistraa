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

const httpUrlSchema = z.url().refine(
	(val) => {
		try {
			const parsed = new URL(val);
			return parsed.protocol === "http:" || parsed.protocol === "https:";
		} catch {
			return false;
		}
	},
	{ message: "Must be a valid http or https URL" },
);

const baseProfileFields = {
	firstName: z.string().trim().min(1).max(100),
	lastName: z.string().trim().min(1).max(100),
	jobRole: z.enum(jobRoleValues),
	industry: z.enum(industryValues),
};

export const onboardingSchema = z.discriminatedUnion("accountType", [
	z.object({
		accountType: z.literal("INDIVIDUAL"),
		...baseProfileFields,
	}),
	z.object({
		accountType: z.literal("ORGANIZATION"),
		...baseProfileFields,
		organizationName: z.string().trim().min(1).max(150),
		organizationWebsiteUrl: httpUrlSchema,
	}),
]);

export type OnboardingInput = z.infer<typeof onboardingSchema>;
