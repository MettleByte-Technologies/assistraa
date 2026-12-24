-- Fix ambiguous column reference in fn_create_report_import RETURNING clause by aliasing target table as ri.

CREATE OR REPLACE FUNCTION public.fn_create_report_import(
  p_workspace_id uuid,
  p_report_id uuid,
  p_created_by_id uuid,
  p_mapping jsonb
)
RETURNS TABLE(
  "outcome" text,
  "id" uuid,
  "reportId" uuid,
  "workspaceId" uuid,
  "status" text,
  "phase" text,
  "totalRows" int,
  "processedRows" int,
  "invalidRows" int,
  "duplicateInFileRows" int,
  "duplicateExistingRows" int,
  "skippedRows" int,
  "importedRows" int,
  "blankSkuRows" int,
  "createdProducts" int,
  "createdVariants" int,
  "fulfillmentFallbackRows" int,
  "multiPriceSkus" int,
  "statusCounts" jsonb,
  "errorSamples" jsonb,
  "errorCounts" jsonb,
  "failureCode" text,
  "failureMessage" text,
  "startedAt" timestamptz,
  "finishedAt" timestamptz,
  "updatedAt" timestamptz
)
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_status public."ReportStatus";
  v_has_active boolean;
BEGIN
  SELECT r."status"
  INTO v_status
  FROM public."report" r
  WHERE r."id" = p_report_id
    AND r."workspaceId" = p_workspace_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'REPORT_NOT_FOUND'::text, NULL::uuid, NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::jsonb, NULL::jsonb, NULL::jsonb, NULL::text, NULL::text, NULL::timestamptz, NULL::timestamptz, NULL::timestamptz;
    RETURN;
  END IF;

  IF v_status <> 'DRAFT'::public."ReportStatus" THEN
    RETURN QUERY SELECT 'NOT_DRAFT'::text, NULL::uuid, NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::jsonb, NULL::jsonb, NULL::jsonb, NULL::text, NULL::text, NULL::timestamptz, NULL::timestamptz, NULL::timestamptz;
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public."report_import" ri
    WHERE ri."reportId" = p_report_id
      AND ri."workspaceId" = p_workspace_id
      AND ri."status" NOT IN ('FAILED'::public."ReportImportStatus", 'CANCELLED'::public."ReportImportStatus")
  ) INTO v_has_active;

  IF v_has_active THEN
    RETURN QUERY SELECT 'ACTIVE_IMPORT_EXISTS'::text, NULL::uuid, NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::jsonb, NULL::jsonb, NULL::jsonb, NULL::text, NULL::text, NULL::timestamptz, NULL::timestamptz, NULL::timestamptz;
    RETURN;
  END IF;

  RETURN QUERY
  INSERT INTO public."report_import" AS ri (
    "id", "reportId", "workspaceId", "createdById", "status", "phase", "mapping", "startedAt", "updatedAt"
  )
  VALUES (
    public.uuidv7(),
    p_report_id,
    p_workspace_id,
    p_created_by_id,
    'UPLOADING'::public."ReportImportStatus",
    'UPLOADING',
    p_mapping,
    now(),
    now()
  )
  RETURNING
    'OK'::text,
    ri."id",
    ri."reportId",
    ri."workspaceId",
    ri."status"::text,
    ri."phase",
    ri."totalRows",
    ri."processedRows",
    ri."invalidRows",
    ri."duplicateInFileRows",
    ri."duplicateExistingRows",
    ri."skippedRows",
    ri."importedRows",
    ri."blankSkuRows",
    ri."createdProducts",
    ri."createdVariants",
    ri."fulfillmentFallbackRows",
    ri."multiPriceSkus",
    ri."statusCounts",
    ri."errorSamples",
    ri."errorCounts",
    ri."failureCode",
    ri."failureMessage",
    ri."startedAt",
    ri."finishedAt",
    ri."updatedAt";
END;
$$;
