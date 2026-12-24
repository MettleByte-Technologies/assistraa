-- Fix RETURNS TABLE timestamp(3) types to match Prisma DateTime columns, and ensure fn_insert_report_import_rows_batch exists.

DROP FUNCTION IF EXISTS public.fn_create_report_import(uuid, uuid, uuid, jsonb);

CREATE FUNCTION public.fn_create_report_import(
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
  "startedAt" timestamp(3),
  "finishedAt" timestamp(3),
  "updatedAt" timestamp(3)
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
    RETURN QUERY SELECT 'REPORT_NOT_FOUND'::text, NULL::uuid, NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::jsonb, NULL::jsonb, NULL::jsonb, NULL::text, NULL::text, NULL::timestamp(3), NULL::timestamp(3), NULL::timestamp(3);
    RETURN;
  END IF;

  IF v_status <> 'DRAFT'::public."ReportStatus" THEN
    RETURN QUERY SELECT 'NOT_DRAFT'::text, NULL::uuid, NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::jsonb, NULL::jsonb, NULL::jsonb, NULL::text, NULL::text, NULL::timestamp(3), NULL::timestamp(3), NULL::timestamp(3);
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
    RETURN QUERY SELECT 'ACTIVE_IMPORT_EXISTS'::text, NULL::uuid, NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::jsonb, NULL::jsonb, NULL::jsonb, NULL::text, NULL::text, NULL::timestamp(3), NULL::timestamp(3), NULL::timestamp(3);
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


DROP FUNCTION IF EXISTS public.fn_complete_report(uuid, uuid, int);

CREATE FUNCTION public.fn_complete_report(
  p_workspace_id uuid,
  p_report_id uuid,
  p_channel_fee_percent int
)
RETURNS TABLE(
  "outcome" text,
  "id" uuid,
  "workspaceId" uuid,
  "name" text,
  "salesChannel" text,
  "dateFrom" date,
  "dateTo" date,
  "status" text,
  "canadaProfitsCents" int,
  "reimbursementsInputCents" int,
  "totalSalesCents" bigint,
  "reimbursementsCents" bigint,
  "totalIncomeCents" bigint,
  "operatingExpenseCents" bigint,
  "fixedExpensesCents" bigint,
  "totalCostCents" bigint,
  "netProfitCents" bigint,
  "netProfitPercentHundredths" bigint,
  "doneAt" timestamp(3),
  "createdById" uuid,
  "createdAt" timestamp(3),
  "updatedAt" timestamp(3),
  "latestImportId" uuid,
  "latestImportStatus" text
)
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_rep public."report"%ROWTYPE;
  v_latest_import_id uuid;
  v_latest_import_status text;
  v_has_lines boolean := false;
  v_total_sales numeric := 0;
  v_total_cost numeric := 0;
  v_fixed_expenses numeric := 0;
  v_reimbursements bigint;
  v_total_income bigint;
  v_operating_expense bigint;
  v_net_profit bigint;
  v_net_profit_pct_hundredths bigint;
BEGIN
  SELECT *
  INTO v_rep
  FROM public."report" r
  WHERE r."id" = p_report_id
    AND r."workspaceId" = p_workspace_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'REPORT_NOT_FOUND'::text, NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::date, NULL::date, NULL::text, NULL::int, NULL::int, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::timestamp(3), NULL::uuid, NULL::timestamp(3), NULL::timestamp(3), NULL::uuid, NULL::text;
    RETURN;
  END IF;

  IF v_rep."status" <> 'DRAFT'::public."ReportStatus" THEN
    RETURN QUERY SELECT 'ALREADY_COMPLETED'::text, NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::date, NULL::date, NULL::text, NULL::int, NULL::int, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::timestamp(3), NULL::uuid, NULL::timestamp(3), NULL::timestamp(3), NULL::uuid, NULL::text;
    RETURN;
  END IF;

  SELECT li."id", li."status"::text
  INTO v_latest_import_id, v_latest_import_status
  FROM public."report_import" li
  WHERE li."reportId" = p_report_id
    AND li."workspaceId" = p_workspace_id
  ORDER BY li."startedAt" DESC, li."id" DESC
  LIMIT 1;

  IF v_latest_import_id IS NULL OR v_latest_import_status IS DISTINCT FROM 'COMPLETED' THEN
    RETURN QUERY SELECT 'IMPORT_NOT_COMPLETED'::text, NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::date, NULL::date, NULL::text, NULL::int, NULL::int, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::timestamp(3), NULL::uuid, NULL::timestamp(3), NULL::timestamp(3), NULL::uuid, NULL::text;
    RETURN;
  END IF;

  SELECT
    COUNT(*) > 0,
    COALESCE(SUM(
      (
        (rol."priceCents"::numeric * rol."quantity"::numeric)
        - rol."discountCents"::numeric
        + rol."incentiveCents"::numeric
      ) * CASE WHEN rol."statusKey" IN ('cancelled', 'canceled') THEN -1 ELSE 1 END
    ), 0),
    COALESCE(SUM(
      CASE WHEN rvc."id" IS NULL THEN 0::numeric
      ELSE (
        (
          rvc."cogs"::numeric
          + rvc."prepAndLabel"::numeric
          + rvc."channelInbound"::numeric
          + rvc."shippingCost"::numeric
          + rvc."inboundWarehouse"::numeric
          + rvc."otherCosts"::numeric
          + FLOOR((rvc."salesPriceCents"::numeric * p_channel_fee_percent::numeric + 50) / 100)
        )
        * rol."quantity"::numeric
        * CASE WHEN rol."statusKey" IN ('cancelled', 'canceled') THEN -1 ELSE 1 END
      )
      END
    ), 0)
  INTO v_has_lines, v_total_sales, v_total_cost
  FROM public."report_order_line" rol
  LEFT JOIN public."report_variant_cost" rvc
    ON rvc."reportId" = rol."reportId"
    AND rvc."variantId" = rol."variantId"
  WHERE rol."reportId" = p_report_id
    AND rol."workspaceId" = p_workspace_id;

  IF NOT v_has_lines THEN
    RETURN QUERY SELECT 'NO_LINES'::text, NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::date, NULL::date, NULL::text, NULL::int, NULL::int, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::timestamp(3), NULL::uuid, NULL::timestamp(3), NULL::timestamp(3), NULL::uuid, NULL::text;
    RETURN;
  END IF;

  SELECT COALESCE(SUM(fe."amountCents"::numeric), 0)
  INTO v_fixed_expenses
  FROM public."report_fixed_expense" fe
  WHERE fe."reportId" = p_report_id
    AND fe."workspaceId" = p_workspace_id;

  v_reimbursements := COALESCE(v_rep."canadaProfitsCents", 0)::bigint + COALESCE(v_rep."reimbursementsInputCents", 0)::bigint;
  v_total_income := v_total_sales::bigint + v_reimbursements;
  v_operating_expense := v_total_cost::bigint + v_fixed_expenses::bigint;
  v_net_profit := v_total_income - v_operating_expense;

  IF v_operating_expense <= 0 THEN
    v_net_profit_pct_hundredths := NULL;
  ELSE
    v_net_profit_pct_hundredths := (
      DIV(
        ABS(v_net_profit)::numeric * 10000 * 2 + v_operating_expense::numeric,
        v_operating_expense::numeric * 2
      )::bigint
      * CASE WHEN v_net_profit < 0 THEN -1 ELSE 1 END
    );
  END IF;

  RETURN QUERY
  UPDATE public."report" r
  SET
    "status" = 'DONE'::public."ReportStatus",
    "totalSalesCents" = v_total_sales::bigint,
    "reimbursementsCents" = v_reimbursements,
    "totalIncomeCents" = v_total_income,
    "operatingExpenseCents" = v_operating_expense,
    "fixedExpensesCents" = v_fixed_expenses::bigint,
    "totalCostCents" = v_total_cost::bigint,
    "netProfitCents" = v_net_profit,
    "netProfitPercentHundredths" = v_net_profit_pct_hundredths,
    "doneAt" = now(),
    "updatedAt" = now()
  WHERE r."id" = p_report_id
    AND r."workspaceId" = p_workspace_id
  RETURNING
    'OK'::text,
    r."id",
    r."workspaceId",
    r."name",
    r."salesChannel"::text,
    r."dateFrom",
    r."dateTo",
    r."status"::text,
    r."canadaProfitsCents",
    r."reimbursementsInputCents",
    r."totalSalesCents",
    r."reimbursementsCents",
    r."totalIncomeCents",
    r."operatingExpenseCents",
    r."fixedExpensesCents",
    r."totalCostCents",
    r."netProfitCents",
    r."netProfitPercentHundredths",
    r."doneAt",
    r."createdById",
    r."createdAt",
    r."updatedAt",
    v_latest_import_id,
    v_latest_import_status;
END;
$$;


CREATE OR REPLACE FUNCTION public.fn_insert_report_import_rows_batch(
  p_import_id uuid,
  p_row_numbers int4[],
  p_order_ids text[],
  p_order_dates date[],
  p_statuses text[],
  p_status_keys text[],
  p_product_names text[],
  p_product_name_keys text[],
  p_asins text[],
  p_skus text[],
  p_sku_keys text[],
  p_variant_names text[],
  p_variant_types text[],
  p_fulfillment_raws text[],
  p_quantities int4[],
  p_price_cents int4[],
  p_discount_cents int4[],
  p_incentive_cents int4[],
  p_processed_rows int4 DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_inserted int := 0;
BEGIN
  INSERT INTO public."report_import_row" (
    "importId", "rowNumber", "orderId", "orderDate", "status", "statusKey",
    "productName", "productNameKey", "asin", "sku", "skuKey",
    "variantName", "variantType", "fulfillmentRaw",
    "quantity", "priceCents", "discountCents", "incentiveCents", "rowState"
  )
  SELECT
    p_import_id,
    t."rowNumber",
    t."orderId",
    t."orderDate",
    t."status",
    t."statusKey",
    t."productName",
    t."productNameKey",
    t."asin",
    t."sku",
    t."skuKey",
    t."variantName",
    t."variantType",
    t."fulfillmentRaw",
    t."quantity",
    t."priceCents",
    t."discountCents",
    t."incentiveCents",
    'OK'::public."ReportImportRowState"
  FROM UNNEST(
    p_row_numbers,
    p_order_ids,
    p_order_dates,
    p_statuses,
    p_status_keys,
    p_product_names,
    p_product_name_keys,
    p_asins,
    p_skus,
    p_sku_keys,
    p_variant_names,
    p_variant_types,
    p_fulfillment_raws,
    p_quantities,
    p_price_cents,
    p_discount_cents,
    p_incentive_cents
  ) AS t(
    "rowNumber", "orderId", "orderDate", "status", "statusKey",
    "productName", "productNameKey", "asin", "sku", "skuKey",
    "variantName", "variantType", "fulfillmentRaw",
    "quantity", "priceCents", "discountCents", "incentiveCents"
  );
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF p_processed_rows IS NOT NULL AND v_inserted > 0 THEN
    UPDATE public."report_import"
    SET "processedRows" = p_processed_rows, "updatedAt" = now()
    WHERE "id" = p_import_id;
  END IF;
END;
$$;
