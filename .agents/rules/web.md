---

trigger: glob
globs: "apps/web/**, packages/ui/**"
description: "Web structure, layering, shadcn isolation and Next.js notes for apps/web and packages/ui."
---

# Web rules

## Structure

```
apps/web/
  app/ (marketing)/ (auth)/ (app)/   route groups: routes and layouts only (parentheses are not in URLs)
  features/<feature>/   components/, api.ts, hooks.ts, labels.ts
  components/           app-wide pieces (sidebar, user menu)
  lib/ env.ts axios.ts query-client.ts auth-client.ts
  providers/
packages/ui/            ALL shadcn components, hooks, utils, global styles
```

## Rules

- Pages in app/ stay thin and compose features/*.
- Server data goes through TanStack Query hooks in features/_/hooks.ts. HTTP calls live in features/_/api.ts using lib/axios.ts.
- Forms use React Hook Form with zodResolver and schemas from @workspace/shared.
- shadcn files live ONLY in packages/ui. Never copy them into apps/web. Import as @workspace/ui/components/...
- Enum labels live in features/<feature>/labels.ts as Record<EnumType, string>.
- Next.js here has breaking changes: before editing Next config, layouts or routing, read apps/web/node_modules/next/dist/docs/ and follow it over memory.
- we have our own icons so use them from the /packages/icons/
