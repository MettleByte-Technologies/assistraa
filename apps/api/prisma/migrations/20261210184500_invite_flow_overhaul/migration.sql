-- CreateEnum
CREATE TYPE "InvitationType" AS ENUM ('ORG_MEMBER', 'WORKSPACE_GUEST');

-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED');

-- CreateTable
CREATE TABLE "invitation_workspace" (
    "invitationId" UUID NOT NULL,
    "workspaceId" UUID NOT NULL,

    CONSTRAINT "invitation_workspace_pkey" PRIMARY KEY ("invitationId","workspaceId")
);

-- CreateTable
CREATE TABLE "invite_lineage" (
    "ancestorId" UUID NOT NULL,
    "descendantId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invite_lineage_pkey" PRIMARY KEY ("ancestorId","descendantId")
);

-- AlterTable: nullable orgId on profile, workspace, invitation; add workspace_member.role
ALTER TABLE "profile" ALTER COLUMN "orgId" DROP NOT NULL;
ALTER TABLE "workspace" ALTER COLUMN "orgId" DROP NOT NULL;
ALTER TABLE "invitation" ALTER COLUMN "orgId" DROP NOT NULL;
ALTER TABLE "workspace_member" ADD COLUMN "role" "Role";

-- AlterTable: add new invitation columns with temporary defaults for backfill
ALTER TABLE "invitation"
  ADD COLUMN "type" "InvitationType",
  ADD COLUMN "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "invitedUserId" UUID,
  ADD COLUMN "revokedAt" TIMESTAMP(3),
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- 1. Migrate existing INDIVIDUAL users: remove internal orgs & null out orgId
UPDATE "workspace" w
SET "orgId" = NULL
FROM "profile" p
WHERE p."accountType" = 'INDIVIDUAL'
  AND w."orgId" = p."orgId";

UPDATE "invitation" i
SET "orgId" = NULL
FROM "profile" p
WHERE p."accountType" = 'INDIVIDUAL'
  AND i."orgId" = p."orgId";

UPDATE "workspace_member" wm
SET "role" = 'SUPER_ADMIN'::"Role"
FROM "workspace" w
JOIN "profile" p ON p."userId" = w."createdById"
WHERE wm."workspaceId" = w."id"
  AND wm."userId" = p."userId"
  AND p."accountType" = 'INDIVIDUAL';

WITH individual_orgs AS (
  SELECT DISTINCT "orgId"
  FROM "profile"
  WHERE "accountType" = 'INDIVIDUAL'
    AND "orgId" IS NOT NULL
)
UPDATE "profile"
SET "orgId" = NULL
WHERE "accountType" = 'INDIVIDUAL';

DELETE FROM "member" m
USING "organization" o, "profile" p
WHERE m."orgId" = o."id"
  AND o."ownerId" = p."userId"
  AND p."accountType" = 'INDIVIDUAL';

DELETE FROM "organization" o
USING "profile" p
WHERE o."ownerId" = p."userId"
  AND p."accountType" = 'INDIVIDUAL';

-- 2. Backfill invite_lineage from profile.invitePath for ORGANIZATION profiles
INSERT INTO "invite_lineage" ("ancestorId", "descendantId")
SELECT
  ancestor_id::uuid,
  p."userId"
FROM "profile" p,
LATERAL unnest(string_to_array(trim(both '/' from p."invitePath"), '/')) AS ancestor_id
WHERE p."accountType" = 'ORGANIZATION'
  AND p."invitePath" <> '/'
  AND ancestor_id <> ''
  AND ancestor_id::uuid <> p."userId"
ON CONFLICT ("ancestorId", "descendantId") DO NOTHING;

-- 3. Backfill invitation_workspace, invitation.type, and mark existing invitations EXPIRED
INSERT INTO "invitation_workspace" ("invitationId", "workspaceId")
SELECT "id", "workspaceId"
FROM "invitation"
WHERE "workspaceId" IS NOT NULL
ON CONFLICT ("invitationId", "workspaceId") DO NOTHING;

UPDATE "invitation"
SET
  "type" = CASE
    WHEN "orgId" IS NULL THEN 'WORKSPACE_GUEST'::"InvitationType"
    ELSE 'ORG_MEMBER'::"InvitationType"
  END,
  "status" = 'EXPIRED'::"InvitationStatus";

ALTER TABLE "invitation" ALTER COLUMN "type" SET NOT NULL;

-- 4. Drop old columns and indexes
ALTER TABLE "invitation" DROP CONSTRAINT IF EXISTS "invitation_workspaceId_fkey";
DROP INDEX IF EXISTS "invitation_workspaceId_idx";
ALTER TABLE "invitation" DROP COLUMN "workspaceId";
ALTER TABLE "invitation" DROP COLUMN IF EXISTS "rejectedAt";

DROP INDEX IF EXISTS "profile_invitePath_idx";
ALTER TABLE "profile" DROP COLUMN "invitePath";

-- CreateIndex
CREATE UNIQUE INDEX "invitation_invitedUserId_key" ON "invitation"("invitedUserId");
CREATE INDEX "invitation_status_idx" ON "invitation"("status");
CREATE INDEX "invitation_workspace_workspaceId_idx" ON "invitation_workspace"("workspaceId");
CREATE INDEX "invite_lineage_descendantId_idx" ON "invite_lineage"("descendantId");

-- AddForeignKey
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_invitedUserId_fkey" FOREIGN KEY ("invitedUserId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "invitation_workspace" ADD CONSTRAINT "invitation_workspace_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "invitation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "invitation_workspace" ADD CONSTRAINT "invitation_workspace_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "invite_lineage" ADD CONSTRAINT "invite_lineage_ancestorId_fkey" FOREIGN KEY ("ancestorId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "invite_lineage" ADD CONSTRAINT "invite_lineage_descendantId_fkey" FOREIGN KEY ("descendantId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
