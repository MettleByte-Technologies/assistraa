import { fromNodeHeaders } from "better-auth/node";
import type { NextFunction, Request, Response } from "express";
import { AppError } from "../lib/app-error";
import { auth } from "../lib/auth";
import type { AuthLocals } from "../types/auth-locals";

export async function requireAuth(
	req: Request,
	res: Response<unknown, AuthLocals>,
	next: NextFunction,
): Promise<void> {
	const rawResult = await auth.api.getSession({
		headers: fromNodeHeaders(req.headers),
		returnHeaders: true,
	});

	let sessionData: Awaited<ReturnType<typeof auth.api.getSession>>;
	if (rawResult && "response" in rawResult && "headers" in rawResult) {
		sessionData = rawResult.response;
		if (typeof rawResult.headers.getSetCookie === "function") {
			for (const cookie of rawResult.headers.getSetCookie()) {
				res.append("Set-Cookie", cookie);
			}
		}
	} else {
		sessionData = rawResult;
	}

	if (!sessionData) {
		throw new AppError(401, "Unauthorized");
	}

	res.locals.authUser = {
		id: sessionData.user.id,
		email: sessionData.user.email,
		name: sessionData.user.name,
		emailVerified: Boolean(sessionData.user.emailVerified),
	};

	const sessionRecord = sessionData.session as {
		id: string;
		activeOrganizationId?: string | null;
		activeWorkspaceId?: string | null;
	};

	res.locals.authSession = {
		id: sessionRecord.id,
		activeOrganizationId: sessionRecord.activeOrganizationId ?? null,
		activeWorkspaceId: sessionRecord.activeWorkspaceId ?? null,
	};

	next();
}
