import { z } from "zod";

export const ROLES = ["SUPER_ADMIN", "ADMIN", "USER"] as const;
export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;
