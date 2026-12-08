export const INDUSTRIES = [
	{ value: "technology", label: "Technology" },
	{ value: "finance-and-banking", label: "Finance and Banking" },
	{ value: "healthcare", label: "Healthcare" },
	{ value: "manufacturing", label: "Manufacturing" },
	{ value: "retail", label: "Retail" },
	{ value: "energy-and-utilities", label: "Energy and Utilities" },
	{ value: "automotive", label: "Automotive" },
	{ value: "hospitality-and-tourism", label: "Hospitality and Tourism" },
	{ value: "consulting", label: "Consulting" },
	{ value: "education", label: "Education" },
	{ value: "media-and-entertainment", label: "Media and Entertainment" },
	{
		value: "transportation-and-logistics",
		label: "Transportation and Logistics",
	},
	{
		value: "real-estate-and-construction",
		label: "Real Estate and Construction",
	},
	{ value: "aerospace-and-defense", label: "Aerospace and Defense" },
	{
		value: "agriculture-and-food-production",
		label: "Agriculture and Food Production",
	},
	{ value: "telecommunications", label: "Telecommunications" },
	{ value: "pharmaceuticals", label: "Pharmaceuticals" },
	{ value: "insurance", label: "Insurance" },
	{
		value: "professional-services",
		label: "Professional Services (Legal, Accounting, etc.)",
	},
	{
		value: "non-profit-and-social-services",
		label: "Non-Profit and Social Services",
	},
	{ value: "travel", label: "Travel" },
] as const;

export const JOB_ROLES = [
	{ value: "product-manager", label: "Product Manager" },
	{ value: "engineer", label: "Engineer" },
	{ value: "designer", label: "Designer" },
	{ value: "marketing-professionals", label: "Marketing Professionals" },
	{ value: "quality-assurance", label: "Quality Assurance" },
	{ value: "executive-leadership", label: "Executive / Leadership" },
	{
		value: "ecommerce-catalog-manager",
		label: "Ecommerce catalog manager",
	},
] as const;

export type IndustrySlug = (typeof INDUSTRIES)[number]["value"];
export type JobRoleSlug = (typeof JOB_ROLES)[number]["value"];
