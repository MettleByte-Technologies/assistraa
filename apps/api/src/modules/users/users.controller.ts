import { onboardingSchema } from "@workspace/shared";
import type { Request, Response } from "express";
import { defaultMailer } from "../../lib/email";
import { prisma } from "../../lib/prisma";
import type { AuthLocals } from "../../types/auth-locals";
import { completeOnboarding, getCurrentUser } from "./users.service";

export async function getMeController(
	_req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const user = await getCurrentUser(prisma, res.locals.authUser.id);
	res.json({ user });
}

export async function onboardingController(
	req: Request,
	res: Response<unknown, AuthLocals>,
): Promise<void> {
	const input = onboardingSchema.parse(req.body);
	const result = await completeOnboarding(
		{ db: prisma, mailer: defaultMailer },
		{
			authUser: res.locals.authUser,
			authSessionId: res.locals.authSession.id,
			input,
		},
	);
	res.status(201).json(result);
}
