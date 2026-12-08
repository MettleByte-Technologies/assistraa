---

trigger: glob
globs: "packages/shared/**, apps/api/src/lib/enum-checks.ts"
description: "Zod schemas and enums shared by api and web."
---

# Shared schema and enum rules

## Schemas

- Anything used by BOTH apps lives in packages/shared/src/<feature>/. Never define the same schema in an app. One-app-only schemas stay in that app's feature folder.
- Files per feature: <feature>.enums.ts, <feature>.schema.ts (Zod schemas + inferred types), index.ts. Export each feature from packages/shared/src/index.ts. package.json has "sideEffects": false.
- Naming: camelCaseSchema, type PascalCase via z.infer. Never hand-write a type when a schema exists. Shared must not depend on Prisma.

## Enums

- Never use the TypeScript `enum` keyword. Define a const array in <feature>.enums.ts plus a Zod enum and an inferred type. Values are UPPER_SNAKE_CASE strings, constants plural (ACCOUNT_TYPES).
- Enums that cross the API boundary are mirrored in schema.prisma with identical members and checked at compile time in apps/api/src/lib/enum-checks.ts.
- Known enums: AccountType = INDIVIDUAL | ORGANIZATION. Role = SUPER_ADMIN | ADMIN | USER.
- Industry and job role are NOT enums. Store as String slugs; define INDUSTRIES and JOB_ROLES (value + label) in packages/shared/src/users/ and validate with Zod. No Prisma enum, no enum-check.
- "Role" means the system role (Role enum). The user's job title is "job role". Never mix them.
- Examples: docs/patterns.md.
