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


## Workspaces & RBAC [done]
- [x] Added `GET /api/workspaces`, `GET /api/workspaces/:workspaceId` (`404` when hidden), `POST /api/workspaces`, `PATCH /api/workspaces/:workspaceId`, `DELETE /api/workspaces/:workspaceId` (soft delete + default workspace session fallback)
- [x] Moved RBAC to pure `policy.ts` (`can`, `assertCan`, `invitableRoles`, `visibleWorkspacesWhere`) + per-request `loadActor` (`actor.ts`); removed `requireWorkspaceRole` middleware
- [x] Unified onboarding so `INDIVIDUAL` accounts get an internal `Organization` + `Member(SUPER_ADMIN)`
Files: `apps/api/src/lib/policy.ts`, `apps/api/src/lib/actor.ts`, `apps/api/src/modules/workspaces/`, `apps/api/src/modules/users/users.service.ts`, `packages/shared/src/workspaces/workspaces.schema.ts`
Notes: Needs review: `policy.ts`, `actor.ts`, `deleteWorkspace`, and pending Prisma migration.
Open: Prisma migration awaiting backfill approval.


## Invitations Module & Workspace Permissions [done]
- [x] Created `modules/invitations/` (`GET /api/invitations`, `POST /api/invitations/:invitationId/accept`, `POST /api/invitations/:invitationId/reject`, `POST /api/invitations/accept`)
- [x] Added `sendWorkspaceInvitationEmail` in `lib/email.ts` (links to `/workspaces` for existing users, `/signup?email=...` for new users)
- [x] Added `permissions: { canEdit, canDelete }` and `canCreateWorkspace` to `GET /api/workspaces`
Files: `apps/api/src/modules/invitations/*`, `apps/api/src/lib/email.ts`, `apps/api/src/modules/workspaces/*`, `apps/api/src/app.ts`
Notes: `POST /api/workspaces/:workspaceId/invitations` delegates to `invitations.service.ts`.
Open: None.

## Invite Flow Overhaul [done]
- [x] `POST /api/invitations` rejects existing accounts (`409`), enforces DB 20/hr rate limit, sets `type` (`ORG_MEMBER` | `WORKSPACE_GUEST`) server-side, auto-revokes prior `PENDING` invites, and emails `/signup?invite=<token>`
- [x] Added `POST /api/invitations/lookup` (rate-limited, token redacted in Pino, generic `400`), `POST /api/invitations/:id/resend`, and `DELETE /api/invitations/:id` (soft-revoke); removed old accept/reject/received endpoints
- [x] Signup `hooks.before`/`after` force `invitation.email`, link `invitedUserId`, and void pending invites (`EXPIRED`) on non-token signup; `completeOnboarding` handles invite-mode transaction (`InviteLineage` for `ORG_MEMBER`, `WorkspaceMember.role` for `WORKSPACE_GUEST`)
- [x] Added `resolveWorkspaceRole` in `actor.ts` and updated `policy.ts` for `orgId = null` and individual workspace owner-only rules
Files: `apps/api/src/lib/actor.ts`, `apps/api/src/lib/policy.ts`, `apps/api/src/lib/auth.ts`, `apps/api/src/lib/logger.ts`, `apps/api/src/modules/invitations/*`, `apps/api/src/modules/users/*`, `apps/api/src/modules/workspaces/*`, `packages/shared/src/*`
Notes: Flagged for human review: token handling, signup email override, onboarding transaction, role caps.
Open: None.
