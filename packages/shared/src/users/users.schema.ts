import { z } from "zod";
import { normalizeHttpUrl } from "../url";
import { roleSchema } from "../workspaces/workspaces.enums";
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
	.overwrite(normalizeHttpUrl)
	.pipe(
		z.url("Please enter a valid website URL (e.g., acme.com).").refine(
			(val) => {
				try {
					const parsed = new URL(val);
					return parsed.protocol === "http:" || parsed.protocol === "https:";
				} catch {
					return false;
				}
			},
			{
				message: "Website URL must use http:// or https:// (e.g., acme.com).",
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

export const invitedOnboardingSchema = z.object({
	...baseProfileFields,
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;
export type InvitedOnboardingInput = z.infer<typeof invitedOnboardingSchema>;

export const userIdParamSchema = z.object({
	userId: z.uuid(),
});

export const listUsersQuerySchema = z.object({
	workspaceId: z.uuid().optional(),
	search: z.string().trim().max(200).optional(),
	sortBy: z.enum(["user", "role", "status"]).default("user"),
	sortOrder: z.enum(["asc", "desc"]).default("asc"),
	page: z.coerce.number().int().min(1).default(1),
	pageSize: z.coerce.number().int().min(1).max(100).default(10),
});

export const updateOrgUserSchema = z
	.object({
		role: roleSchema.optional(),
		workspaceIds: z.array(z.uuid()).optional(),
	})
	.refine((val) => val.role !== undefined || val.workspaceIds !== undefined, {
		message: "At least one field (role or workspaceIds) must be provided.",
	});

export type UserIdParam = z.infer<typeof userIdParamSchema>;
export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
export type UpdateOrgUserInput = z.infer<typeof updateOrgUserSchema>;
