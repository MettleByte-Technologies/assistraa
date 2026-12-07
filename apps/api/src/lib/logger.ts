import pino from "pino";
import { env } from "../config/env";

const levelByEnv = {
	test: "silent",
	development: "debug",
	production: "info",
} as const;

export const logger = pino({
	level: levelByEnv[env.NODE_ENV],
	...(env.NODE_ENV === "development"
		? {
				transport: {
					target: "pino-pretty",
				},
			}
		: {}),
});
