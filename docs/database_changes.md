## User Terms Acceptance [done]

- [x] Added `termsAcceptedAt DateTime?` to `User` in `apps/api/prisma/schema.prisma`
- [x] Applied migration `20261208120631_add_user_terms_accepted_at` and regenerated Prisma client
      Files: `apps/api/prisma/schema.prisma`, `apps/api/prisma/migrations/20261208120631_add_user_terms_accepted_at/migration.sql`
      Notes: All Better Auth IDs remain UUID v7 (`@db.Uuid`).
      Open: None.
