import { z } from "zod";

export const ACCOUNT_TYPES = ["INDIVIDUAL", "ORGANIZATION"] as const;
export const accountTypeSchema = z.enum(ACCOUNT_TYPES);
export type AccountType = z.infer<typeof accountTypeSchema>;
