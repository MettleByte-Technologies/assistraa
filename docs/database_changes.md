## User Terms Acceptance [done]

- [x] Added `termsAcceptedAt DateTime?` to `User` in `apps/api/prisma/schema.prisma`
- [x] Applied migration `20261208120631_add_user_terms_accepted_at` and regenerated Prisma client
      Files: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261208120631_add_user_terms_accepted_at/migration.sql`
      Notes: All Better Auth IDs remain UUID v7 (`@db.Uuid`).
      Open: None.

## Two-Factor Auth [done]
- [x] Added `twoFactorEnabled Boolean @default(true)` on `User` and `TwoFactor` model (`@db.Uuid` UUID v7)
- [x] Applied migration `20261209053557_add_two_factor` and regenerated Prisma client
Files: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261209053557_add_two_factor/migration.sql`
Notes: Defaulting `twoFactorEnabled` to `true` enables Email OTP for every user on login.
Open: None.
