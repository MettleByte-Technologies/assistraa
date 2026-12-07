import { z } from "zod";

const envSchema = z.object({
	NEXT_PUBLIC_API_URL: z.url(),
});

// Next.js only inlines NEXT_PUBLIC_* env vars when referenced as static properties
export const env = envSchema.parse({
	NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
});
