## Signup & Login UI [done]
- [x] Typography scale (`.type-*`) in `packages/ui/src/styles/globals.css` & `/design-system`
- [x] `/signup` (`apps/web/app/(auth)/signup/page.tsx`) with `SignupForm` + 6-digit OTP step
- [x] `/login` (`apps/web/app/(auth)/login/page.tsx`) with `LoginForm` + 2FA / unverified OTP step
Files: `apps/web/features/auth/components/*`, `apps/web/app/(auth)/*`, `packages/ui/src/components/*`
Notes: Built on shadcn `signup-05` structure with `@workspace/ui` buttons and semantic `.type-*` classes.
Open: `/forgot-password`, `/reset-password`, and `/onboarding` UI pages not started.

## Onboarding UI [done]
- [x] `/onboarding` (`apps/web/app/(auth)/onboarding/page.tsx`) with session & `onboardingCompleted` guard
- [x] 2-step `OnboardingForm` (Step 1: Individual vs Organization; Step 2: Name, Role chips, Industry, conditional Org fields)
Files: `apps/web/features/users/*`, `apps/web/app/(auth)/onboarding/page.tsx`
Notes: Uses `@workspace/shared` `onboardingSchema`, `@assistra/icons`, `Combobox`, and `motion` transitions.

## Forgot & Reset Password UI [done]
- [x] `/forgot-password` (`apps/web/app/(auth)/forgot-password/page.tsx`) with generic confirmation state
- [x] `/reset-password` (`apps/web/app/(auth)/reset-password/page.tsx`) with `?token=` guard & `<Suspense>`
Files: `apps/web/features/auth/components/forgot-password-form.tsx`, `apps/web/features/auth/components/reset-password-form.tsx`
Notes: Uses `forgotPasswordSchema`, `resetPasswordSchema` + `confirmPassword`, `@assistra/icons`, and `motion`.

## Navigation [done]
- [x] Data-only navigation tree (`POPOVER_NAVIGATION`, `SIDEBAR_NAVIGATION`, `NAVIGATION_TREE`), `ALL_NAV_KEYS`, and `getVisibleNavTree` in `@workspace/shared`
Files: `packages/shared/src/navigation/navigation.config.ts`, `packages/shared/src/navigation/index.ts`, `apps/api/src/navigation.test.ts`
Notes: Pure TS with no Prisma/Node/route/icon imports; `requiresAccountType: "ORGANIZATION"` on `popover.workspaces`; non-toggleable `popover` & `support`.
Open: Sidebar UI, app shell, `/goals` static page, settings UI, and nav preference API/DB persistence not started.

## App Shell & Sidebar [done]
- [x] `AppSidebar`, `AppShell`, and `NAV_META` route/icon registry in `apps/web/features/navigation/*`
- [x] `(app)` layout (`apps/web/app/(app)/layout.tsx`), static `/goals` page, and post-onboarding/login redirect to `/goals`
Files: `apps/web/features/navigation/*`, `apps/web/app/(app)/*`, `packages/ui/src/components/{popover,avatar,collapsible,tooltip,sheet}.tsx`
Notes: 268px collapsible sidebar with 20px padding, accordion groups, `#EAF1F2` active state with yellow-accented primary icons, and bottom user profile `Popover` with Logout.
Open: Remaining sidebar routes, settings UI, and nav preference API/DB persistence not started.
