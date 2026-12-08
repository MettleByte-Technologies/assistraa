---

trigger: glob
globs: "apps/api/**"
description: "API structure, layering, errors and version traps for apps/api."
---

# API rules

## Structure

```
apps/api/
  prisma/ (schema.prisma, migrations/)   prisma7.config.ts
  src/
    index.ts  app.ts
    config/env.ts
    lib/ logger.ts prisma.ts auth.ts app-error.ts policy.ts enum-checks.ts
    types/ auth-locals.ts
    middlewares/ require-auth.ts error-handler.ts
    jobs/ boss.ts  handlers/
    modules/<feature>/   <feature>.routes.ts .controller.ts .service.ts .test.ts
    generated/prisma/    (generated, gitignored)
```

## Layering

- routes -> controller (HTTP only) -> service (logic + Prisma). No repository layer.
- Controllers never call Prisma and never build error responses. Services never touch req or res.
- Controllers parse body, query and params with schemas from @workspace/shared (schema.parse).
- res.locals is typed with AuthLocals: handlers use Response<unknown, AuthLocals>, no `as string` casts.

## Errors

- Services throw AppError(status, message) from lib/app-error.ts for 400, 401, 403, 404, 409.
- error-handler.ts is registered last: AppError -> its status, ZodError -> 400, anything else -> logged 500.
- Express 5 forwards rejected promises from async handlers. Do not add try/catch only to forward errors.

## Access

- Roles SUPER_ADMIN, ADMIN, USER are stored on WorkspaceMember.role, not on Better Auth's organization plugin. All checks go through can() in lib/policy.ts. Matrix: docs/domain-rules.md.

## Mount order in app.ts

pino-http, helmet, cors, rate limit, Better Auth handler, express.json(), feature routers, errorHandler last.

## Version traps

- Keep Prisma pinned to 7 (prisma@7, @prisma/client@7, @prisma/adapter-pg@7). Prisma 8 is not supported by Better Auth yet. Import the client from src/generated/prisma/client.
- Express 5 wildcard: /api/auth/*splat.
- toNodeHandler(auth) must be mounted BEFORE express.json().
- pg-boss work() handlers receive an ARRAY of jobs: async ([job]) => ...
- Example module: docs/patterns.md.
