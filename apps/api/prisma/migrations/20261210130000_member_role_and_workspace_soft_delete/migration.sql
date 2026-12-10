-- 1. Add new columns before backfilling
ALTER TABLE "member" ADD COLUMN "role" "Role" NOT NULL DEFAULT 'USER';
ALTER TABLE "workspace" ADD COLUMN "deletedAt" TIMESTAMP(3);

-- 2. Backfill internal Organization + Member for existing INDIVIDUAL users (profile.orgId IS NULL)
WITH created_orgs AS (
  INSERT INTO "organization" ("id", "name", "ownerId", "createdAt", "updatedAt")
  SELECT
    gen_random_uuid(),
    TRIM(p."firstName" || ' ' || p."lastName") || '''s organization',
    p."userId",
    NOW(),
    NOW()
  FROM "profile" p
  WHERE p."orgId" IS NULL
  RETURNING "id", "ownerId"
)
UPDATE "profile" p
SET "orgId" = co."id"
FROM created_orgs co
WHERE p."userId" = co."ownerId" AND p."orgId" IS NULL;

UPDATE "workspace" w
SET "orgId" = p."orgId"
FROM "profile" p
WHERE w."createdById" = p."userId" AND w."orgId" IS NULL;

UPDATE "invitation" i
SET "orgId" = w."orgId"
FROM "workspace" w
WHERE i."workspaceId" = w."id" AND i."orgId" IS NULL;

-- 3. Backfill Member.role:
-- 3a. Organization owners -> SUPER_ADMIN (upsert in case owner row was missing)
INSERT INTO "member" ("userId", "orgId", "role", "createdAt")
SELECT o."ownerId", o."id", 'SUPER_ADMIN'::"Role", NOW()
FROM "organization" o
ON CONFLICT ("userId", "orgId")
DO UPDATE SET "role" = 'SUPER_ADMIN'::"Role";

-- 3b. Every other Member -> highest WorkspaceMember.role in that org (default USER)
UPDATE "member" m
SET "role" = COALESCE(
  (
    SELECT CASE MIN(
      CASE wm."role"
        WHEN 'SUPER_ADMIN' THEN 1
        WHEN 'ADMIN' THEN 2
        ELSE 3
      END
    )
      WHEN 1 THEN 'SUPER_ADMIN'::"Role"
      WHEN 2 THEN 'ADMIN'::"Role"
      ELSE 'USER'::"Role"
    END
    FROM "workspace_member" wm
    JOIN "workspace" w ON w."id" = wm."workspaceId"
    WHERE wm."userId" = m."userId" AND w."orgId" = m."orgId"
  ),
  'USER'::"Role"
)
FROM "organization" o
WHERE m."orgId" = o."id" AND m."userId" <> o."ownerId";

-- 4. Tighten constraints and drop WorkspaceMember.role
ALTER TABLE "profile" DROP CONSTRAINT "profile_orgId_fkey";
ALTER TABLE "profile" ALTER COLUMN "orgId" SET NOT NULL;
ALTER TABLE "workspace" ALTER COLUMN "orgId" SET NOT NULL;
ALTER TABLE "invitation" ALTER COLUMN "orgId" SET NOT NULL;
ALTER TABLE "workspace_member" DROP COLUMN "role";

CREATE INDEX "workspace_deletedAt_idx" ON "workspace"("deletedAt");
ALTER TABLE "profile" ADD CONSTRAINT "profile_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
