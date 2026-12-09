## Signup [done]
- [x] `POST /api/auth/sign-up/email`: validates `termsAccepted === true`, stores `termsAcceptedAt`, sends 6-digit OTP; unverified re-signup resends OTP, verified returns generic response
- [x] `POST /api/auth/email-otp/verify-email`: verifies hashed OTP (300s expiry, 3 attempts), auto-signs in session
- [x] `POST /api/auth/email-otp/send-verification-otp`: enforces 60s cooldown & 5/hr per-email limit; per-IP limits on signup and verify
Files: `apps/api/src/lib/auth.ts`, `apps/api/src/lib/email.ts`, `apps/api/src/app.ts`
Notes: Needs review: Better Auth OTP, `onExistingUserSignUp`, and rate-limit hooks.
Open: Google signup not started.

## Onboarding [done]
- [x] `POST /api/users/onboarding`: requires verified session, returns `409` if Profile exists
- [x] Validates `accountType`, `firstName`, `lastName`, `jobRole`, `industry`, and `ORGANIZATION` fields via `@workspace/shared`
- [x] Single transaction sets `User.name`, creates `Profile`, optional `Organization` + `Member`, personal `"<initials>'s workspace"`, and `WorkspaceMember(SUPER_ADMIN)`, then sends welcome email
Files: `packages/shared/src/constants/onboarding.ts`, `packages/shared/src/users/onboarding.ts`, `apps/api/src/modules/users/users.router.ts`, `apps/api/src/middlewares/auth.middleware.ts`
Notes: Kept `/api/users/onboarding` as the single onboarding endpoint.
Open: None.

## Login [done]
- [x] `POST /api/auth/sign-in/email`: verifies email+password (5/15m per email+IP throttle -> 429), rejects unverified with verification OTP, triggers 2FA login OTP (`twoFactorRedirect: true`, no session yet)
- [x] `POST /api/auth/two-factor/verify-otp` & `/send-otp`: 6-digit hashed OTP (5m expiry, 3 attempts, 60s/5hr per email); creates session on verify; TOTP/backup endpoints blocked
- [x] `GET /api/users/me`: exposes `onboardingCompleted` boolean
Files: `apps/api/src/lib/auth.ts`, `apps/api/src/lib/email.ts`, `apps/api/src/modules/users/users.service.ts`
Notes: Needs review: `twoFactor` OTP-only lockdown, `loginLimiter`, and auto-send hook.
Open: None.

## Forgot / Reset Password [done]
- [x] `POST /api/auth/request-password-reset`: generic 200; emails `${APP_URL}/reset-password?token=<token>` (1h single-use) only if verified; 3/hr email + IP limits
- [x] `POST /api/auth/reset-password`: validates `resetPasswordSchema` (min 8 chars), revokes all sessions, sends password-changed email, returns 400 on invalid/expired/used token
Files: `apps/api/src/lib/auth.ts`, `apps/api/src/lib/email.ts`, `apps/api/src/app.ts`, `packages/shared/src/auth/auth.schema.ts`
Notes: Needs review: reset-token handling and session revocation on reset.
Open: None.
