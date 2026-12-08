## Signup [done]
- [x] `POST /api/auth/sign-up/email`: validates `termsAccepted === true`, stores `termsAcceptedAt`, sends 6-digit OTP; unverified re-signup resends OTP, verified returns generic response
- [x] `POST /api/auth/email-otp/verify-email`: verifies hashed OTP (300s expiry, 3 attempts), auto-signs in session
- [x] `POST /api/auth/email-otp/send-verification-otp`: enforces 60s cooldown & 5/hr per-email limit; per-IP limits on signup and verify
Files: `apps/api/src/lib/auth.ts`, `apps/api/src/lib/email.ts`, `apps/api/src/app.ts`
Notes: Needs review: Better Auth OTP, `onExistingUserSignUp`, and rate-limit hooks.
Open: Google signup, login OTP, and forgot password not started.

## Onboarding [done]
- [x] `POST /api/users/onboarding`: requires verified session, returns `409` if Profile exists
- [x] Validates `accountType`, `firstName`, `lastName`, `jobRole`, `industry`, and `ORGANIZATION` fields via `@workspace/shared`
- [x] Single transaction sets `User.name`, creates `Profile`, optional `Organization` + `Member`, personal `"<initials>'s workspace"`, and `WorkspaceMember(SUPER_ADMIN)`, then sends welcome email
Files: `packages/shared/src/constants/onboarding.ts`, `packages/shared/src/users/onboarding.ts`, `apps/api/src/modules/users/users.router.ts`, `apps/api/src/middlewares/auth.middleware.ts`
Notes: Kept `/api/users/onboarding` as the single onboarding endpoint.
Open: None.
