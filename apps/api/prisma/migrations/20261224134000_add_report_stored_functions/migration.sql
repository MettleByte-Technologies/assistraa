-- PostgreSQL stored functions for Reports module (PgBouncer-safe: transaction-scoped locks & ON COMMIT DROP temp tables).

CREATE OR REPLACE FUNCTION public.fn_finalize_report_import(
  p_import_id uuid,
  p_tx_timeout_ms int
)
RETURNS SETOF public."report_import"
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_report_id uuid;
  v_workspace_id uuid;
  v_created_by_id uuid;
  v_status public."ReportImportStatus";
  v_sales_channel public."SalesChannel";
  v_locked boolean;
  v_has_blank boolean;
  v_dup_in_file int := 0;
  v_ok_rows int := 0;
  v_multi_price_skus int := 0;
  v_unassigned_brand_id uuid;
  v_unassigned_category_id uuid;
  v_unassigned_vt_id uuid;
  v_needs_name_match boolean := false;
  v_created_products int := 0;
  v_fulfillment_fallback_rows int := 0;
  v_created_variants int := 0;
  v_imported_rows int := 0;
  v_dup_existing_rows int := 0;
BEGIN
  SELECT
    ri."reportId",
    ri."workspaceId",
    ri."createdById",
    ri."status",
    r."salesChannel"
  INTO
    v_report_id,
    v_workspace_id,
    v_created_by_id,
    v_status,
    v_sales_channel
  FROM public."report_import" ri
  JOIN public."report" r ON r."id" = ri."reportId"
  WHERE ri."id" = p_import_id;

  IF v_status IS DISTINCT FROM 'FINALIZING'::public."ReportImportStatus" THEN
    RETURN;
  END IF;

  SELECT pg_catalog.pg_try_advisory_xact_lock(
    pg_catalog.hashtext('report_finalize'),
    pg_catalog.hashtext(v_workspace_id::text)
  ) INTO v_locked;

  IF NOT COALESCE(v_locked, false) THEN
    RAISE EXCEPTION 'Workspace finalize lock busy' USING ERRCODE = '55P03';
  END IF;

  EXECUTE format('SET LOCAL statement_timeout = %s', p_tx_timeout_ms);

  SELECT EXISTS (
    SELECT 1 FROM public."report_import_row"
    WHERE "importId" = p_import_id
      AND "rowState" = 'OK'::public."ReportImportRowState"
      AND "skuKey" IS NULL
  ) INTO v_has_blank;

  IF v_has_blank THEN
    RAISE EXCEPTION 'Import still has rows with blank SKU' USING ERRCODE = 'P0001';
  END IF;

  -- Phase 1: Dedupe inside the file
  WITH ranked AS (
    SELECT
      "id",
      ROW_NUMBER() OVER (
        PARTITION BY "orderId", "orderDate", "productNameKey", "skuKey", "statusKey"
        ORDER BY "rowNumber" ASC, "id" ASC
      ) AS rn
    FROM public."report_import_row"
    WHERE "importId" = p_import_id
      AND "rowState" = 'OK'::public."ReportImportRowState"
  )
  UPDATE public."report_import_row" r
  SET "rowState" = 'DUPLICATE'::public."ReportImportRowState"
  FROM ranked rk
  WHERE r."id" = rk."id" AND rk.rn > 1;
  GET DIAGNOSTICS v_dup_in_file = ROW_COUNT;

  DROP TABLE IF EXISTS "tmp_report_skus";
  CREATE TEMP TABLE "tmp_report_skus" ON COMMIT DROP AS
  SELECT
    "skuKey",
    COUNT(*)::int AS "rowCount",
    MIN("rowNumber")::int AS "firstRowNumber"
  FROM public."report_import_row"
  WHERE "importId" = p_import_id
    AND "rowState" = 'OK'::public."ReportImportRowState"
  GROUP BY "skuKey";
  CREATE UNIQUE INDEX "tmp_report_skus_pk" ON "tmp_report_skus" ("skuKey");
  ANALYZE "tmp_report_skus";

  SELECT
    COALESCE(SUM("rowCount"), 0)::int,
    (
      SELECT COUNT(*)::int FROM (
        SELECT 1
        FROM public."report_import_row"
        WHERE "importId" = p_import_id AND "rowState" = 'OK'::public."ReportImportRowState"
        GROUP BY "skuKey"
        HAVING COUNT(DISTINCT "priceCents") > 1
      ) s
    )
  INTO v_ok_rows, v_multi_price_skus
  FROM "tmp_report_skus";

  -- Phase 2: Ensure Unassigned & CSV VariantType lookups
  INSERT INTO public."brand" ("id", "workspaceId", "name", "nameKey", "createdById", "createdAt")
  VALUES (public.uuidv7(), v_workspace_id, 'Unassigned', 'unassigned', v_created_by_id, now())
  ON CONFLICT ("workspaceId", "nameKey") DO NOTHING;
  SELECT "id" INTO v_unassigned_brand_id FROM public."brand"
  WHERE "workspaceId" = v_workspace_id AND "nameKey" = 'unassigned';

  INSERT INTO public."product_category" ("id", "workspaceId", "name", "nameKey", "createdById", "createdAt")
  VALUES (public.uuidv7(), v_workspace_id, 'Unassigned', 'unassigned', v_created_by_id, now())
  ON CONFLICT ("workspaceId", "nameKey") DO NOTHING;
  SELECT "id" INTO v_unassigned_category_id FROM public."product_category"
  WHERE "workspaceId" = v_workspace_id AND "nameKey" = 'unassigned';

  INSERT INTO public."variant_type" ("id", "workspaceId", "name", "nameKey", "createdById", "createdAt")
  VALUES (public.uuidv7(), v_workspace_id, 'Unassigned', 'unassigned', v_created_by_id, now())
  ON CONFLICT ("workspaceId", "nameKey") DO NOTHING;

  INSERT INTO public."variant_type" ("id", "workspaceId", "name", "nameKey", "createdById", "createdAt")
  SELECT
    public.uuidv7(),
    v_workspace_id,
    MIN("variantType"),
    lower("variantType"),
    v_created_by_id,
    now()
  FROM public."report_import_row"
  WHERE "importId" = p_import_id
    AND "rowState" = 'OK'::public."ReportImportRowState"
    AND "variantType" IS NOT NULL
  GROUP BY lower("variantType")
  ON CONFLICT ("workspaceId", "nameKey") DO NOTHING;

  SELECT "id" INTO v_unassigned_vt_id FROM public."variant_type"
  WHERE "workspaceId" = v_workspace_id AND "nameKey" = 'unassigned';

  IF v_unassigned_brand_id IS NULL OR v_unassigned_category_id IS NULL OR v_unassigned_vt_id IS NULL THEN
    RAISE EXCEPTION 'Failed to ensure Unassigned lookups' USING ERRCODE = 'P0001';
  END IF;

  -- Phases 3 & 4: Match existing variants & create missing products
  DROP TABLE IF EXISTS "tmp_unmatched_skus";
  CREATE TEMP TABLE "tmp_unmatched_skus" ON COMMIT DROP AS
  WITH unmatched AS MATERIALIZED (
    SELECT s."skuKey", s."rowCount", s."firstRowNumber"
    FROM "tmp_report_skus" s
    WHERE NOT EXISTS (
      SELECT 1 FROM public."variant" v
      WHERE v."workspaceId" = v_workspace_id
        AND v."deletedAt" IS NULL
        AND v."skuKey" = s."skuKey"
    )
  )
  SELECT DISTINCT ON (r."skuKey")
    r."sku",
    r."skuKey",
    r."productNameKey",
    r."productName",
    r."asin",
    COALESCE(NULLIF(btrim(r."variantName"), ''), r."sku") AS "variantName",
    lower(r."variantType") AS "variantTypeKey",
    r."priceCents",
    r."fulfillmentRaw",
    u."firstRowNumber",
    r."id",
    u."rowCount"
  FROM unmatched u
  JOIN public."report_import_row" r
    ON r."importId" = p_import_id
    AND r."rowState" = 'OK'::public."ReportImportRowState"
    AND r."skuKey" = u."skuKey"
    AND r."rowNumber" = u."firstRowNumber"
  ORDER BY r."skuKey" ASC, r."id" ASC;
  ANALYZE "tmp_unmatched_skus";

  DROP TABLE IF EXISTS "tmp_ws_product_asin";
  CREATE TEMP TABLE "tmp_ws_product_asin" ON COMMIT DROP AS
  SELECT DISTINCT ON ("asin")
    "asin",
    "id" AS "productId"
  FROM public."product"
  WHERE "workspaceId" = v_workspace_id
    AND "deletedAt" IS NULL
    AND "asin" IS NOT NULL
  ORDER BY "asin" ASC, "createdAt" ASC;
  CREATE UNIQUE INDEX "tmp_ws_product_asin_pk" ON "tmp_ws_product_asin" ("asin");
  ANALYZE "tmp_ws_product_asin";

  DROP TABLE IF EXISTS "tmp_sku_product_keys";
  CREATE TEMP TABLE "tmp_sku_product_keys" ON COMMIT DROP AS
  WITH name_asin AS (
    SELECT "productNameKey", MIN("asin") AS "resolvedAsin"
    FROM "tmp_unmatched_skus"
    WHERE "asin" IS NOT NULL
    GROUP BY "productNameKey"
  )
  SELECT
    u."skuKey",
    u."productNameKey",
    u."productName",
    u."fulfillmentRaw",
    u."rowCount",
    u."firstRowNumber",
    u."id",
    COALESCE(u."asin", na."resolvedAsin") AS "effectiveAsin",
    CASE
      WHEN COALESCE(u."asin", na."resolvedAsin") IS NOT NULL
        THEN 'ASIN:' || COALESCE(u."asin", na."resolvedAsin")
      ELSE 'NAME:' || u."productNameKey"
    END AS "productKey"
  FROM "tmp_unmatched_skus" u
  LEFT JOIN name_asin na ON na."productNameKey" = u."productNameKey";
  CREATE UNIQUE INDEX "tmp_sku_product_keys_pk" ON "tmp_sku_product_keys" ("skuKey");
  ANALYZE "tmp_sku_product_keys";

  SELECT EXISTS (
    SELECT 1 FROM "tmp_sku_product_keys"
    WHERE "effectiveAsin" IS NULL
  ) INTO v_needs_name_match;

  DROP TABLE IF EXISTS "tmp_ws_product_name";
  IF v_needs_name_match THEN
    CREATE TEMP TABLE "tmp_ws_product_name" ON COMMIT DROP AS
    SELECT DISTINCT ON (s."nameKey")
      s."nameKey" AS "productNameKey",
      s."id" AS "productId"
    FROM (
      SELECT
        "id",
        "createdAt",
        btrim(regexp_replace(lower("name"), '[\s' || chr(160) || ']+', ' ', 'g')) AS "nameKey"
      FROM public."product"
      WHERE "workspaceId" = v_workspace_id
        AND "deletedAt" IS NULL
    ) s
    ORDER BY s."nameKey" ASC, s."createdAt" ASC;
    CREATE UNIQUE INDEX "tmp_ws_product_name_pk" ON "tmp_ws_product_name" ("productNameKey");
    ANALYZE "tmp_ws_product_name";
  ELSE
    CREATE TEMP TABLE "tmp_ws_product_name" ("productNameKey" text PRIMARY KEY, "productId" uuid) ON COMMIT DROP;
  END IF;

  DROP TABLE IF EXISTS "tmp_product_key_map";
  CREATE TEMP TABLE "tmp_product_key_map" ON COMMIT DROP AS
  WITH first_per_product AS (
    SELECT DISTINCT ON ("productKey")
      "productKey",
      "effectiveAsin",
      "productNameKey"
    FROM "tmp_sku_product_keys"
    ORDER BY "productKey" ASC, "firstRowNumber" ASC, "id" ASC
  )
  SELECT
    f."productKey",
    COALESCE(pa."productId", pn."productId") AS "productId"
  FROM first_per_product f
  LEFT JOIN "tmp_ws_product_asin" pa
    ON f."effectiveAsin" IS NOT NULL
    AND pa."asin" = f."effectiveAsin"
  LEFT JOIN "tmp_ws_product_name" pn
    ON f."effectiveAsin" IS NULL
    AND pn."productNameKey" = f."productNameKey"
  WHERE COALESCE(pa."productId", pn."productId") IS NOT NULL;
  CREATE UNIQUE INDEX "tmp_product_key_map_pk" ON "tmp_product_key_map" ("productKey");
  ANALYZE "tmp_product_key_map";

  WITH group_counts AS (
    SELECT "productKey", SUM("rowCount")::int AS "rowCount"
    FROM "tmp_sku_product_keys"
    GROUP BY "productKey"
  ),
  first_per_product AS (
    SELECT DISTINCT ON ("productKey")
      "productKey",
      "effectiveAsin",
      "productName",
      "fulfillmentRaw"
    FROM "tmp_sku_product_keys"
    ORDER BY "productKey" ASC, "firstRowNumber" ASC, "id" ASC
  ),
  missing_products AS (
    SELECT
      public.uuidv7() AS "productId",
      f."productKey",
      f."effectiveAsin",
      f."productName",
      CASE btrim(regexp_replace(lower(COALESCE(f."fulfillmentRaw", '')), '[\s' || chr(160) || ']+', ' ', 'g'))
        WHEN 'fba' THEN 'FBA'
        WHEN 'fbm' THEN 'FBM'
        WHEN 'wfs' THEN 'WFS'
        WHEN 'dropship' THEN 'DROPSHIP'
        WHEN 'drop ship' THEN 'DROPSHIP'
        WHEN 'drop-ship' THEN 'DROPSHIP'
        WHEN 'drop_ship' THEN 'DROPSHIP'
        ELSE NULL
      END AS "normalizedFulfillment",
      gc."rowCount"
    FROM first_per_product f
    JOIN group_counts gc ON gc."productKey" = f."productKey"
    LEFT JOIN "tmp_product_key_map" pkm ON pkm."productKey" = f."productKey"
    WHERE pkm."productKey" IS NULL
  ),
  inserted_products AS (
    INSERT INTO public."product" (
      "id", "workspaceId", "brandId", "productCategoryId",
      "name", "upc", "asin", "salesChannel", "fulfillment",
      "links", "description", "createdById", "createdAt", "updatedAt"
    )
    SELECT
      m."productId",
      v_workspace_id,
      v_unassigned_brand_id,
      v_unassigned_category_id,
      m."productName",
      NULL,
      m."effectiveAsin",
      v_sales_channel,
      COALESCE(m."normalizedFulfillment", 'FBM')::public."FulfillmentType",
      ARRAY[]::text[],
      NULL,
      v_created_by_id,
      now(),
      now()
    FROM missing_products m
    RETURNING "id"
  ),
  inserted_map AS (
    INSERT INTO "tmp_product_key_map" ("productKey", "productId")
    SELECT m."productKey", m."productId"
    FROM missing_products m
    ON CONFLICT ("productKey") DO NOTHING
    RETURNING 1
  )
  SELECT
    (SELECT COALESCE(COUNT(*), 0)::int FROM inserted_products),
    (SELECT COALESCE(SUM(CASE WHEN m."normalizedFulfillment" IS NULL THEN m."rowCount" ELSE 0 END), 0)::int FROM missing_products m)
  INTO v_created_products, v_fulfillment_fallback_rows;

  IF v_created_products > 0 THEN
    ANALYZE "tmp_product_key_map";
  END IF;

  -- Phase 5: Create missing variants
  WITH mapped_sku AS (
    SELECT
      u."sku",
      u."skuKey",
      u."variantName",
      u."priceCents",
      u."firstRowNumber",
      COALESCE(vt."id", v_unassigned_vt_id) AS "variantTypeId",
      pkm."productId"
    FROM "tmp_unmatched_skus" u
    JOIN "tmp_sku_product_keys" spk ON spk."skuKey" = u."skuKey"
    JOIN "tmp_product_key_map" pkm ON pkm."productKey" = spk."productKey"
    LEFT JOIN public."variant_type" vt
      ON vt."workspaceId" = v_workspace_id
      AND vt."nameKey" = u."variantTypeKey"
  ),
  existing_max AS (
    SELECT "productId", COALESCE(MAX("position"), -1)::int AS "maxPos"
    FROM public."variant"
    WHERE "deletedAt" IS NULL
      AND "productId" IN (SELECT DISTINCT "productId" FROM mapped_sku)
    GROUP BY "productId"
  ),
  to_insert AS (
    SELECT
      m.*,
      COALESCE(em."maxPos", -1) + (
        ROW_NUMBER() OVER (
          PARTITION BY m."productId"
          ORDER BY m."firstRowNumber" ASC
        )
      )::int AS "position"
    FROM mapped_sku m
    LEFT JOIN existing_max em ON em."productId" = m."productId"
  )
  INSERT INTO public."variant" (
    "id", "productId", "workspaceId", "variantTypeId",
    "name", "sku", "skuKey", "position",
    "sellingPrice", "shippingCharged", "cogs", "prepAndLabel",
    "channelInbound", "shippingCost", "inboundWarehouse", "otherCosts",
    "createdAt", "updatedAt"
  )
  SELECT
    public.uuidv7(),
    t."productId",
    v_workspace_id,
    t."variantTypeId",
    t."variantName",
    t."sku",
    t."skuKey",
    t."position",
    t."priceCents",
    0, 0, 0, 0, 0, 0, 0,
    now(),
    now()
  FROM to_insert t
  ON CONFLICT ("workspaceId", "skuKey") WHERE "deletedAt" IS NULL DO NOTHING;
  GET DIAGNOSTICS v_created_variants = ROW_COUNT;

  -- Phase 6: Snapshot ReportVariantCost
  DROP TABLE IF EXISTS "tmp_sku_variant";
  CREATE TEMP TABLE "tmp_sku_variant" ON COMMIT DROP AS
  SELECT
    ds."skuKey",
    v."id" AS "variantId"
  FROM "tmp_report_skus" ds
  JOIN public."variant" v
    ON v."workspaceId" = v_workspace_id
    AND v."deletedAt" IS NULL
    AND v."skuKey" = ds."skuKey";
  CREATE UNIQUE INDEX "tmp_sku_variant_pk" ON "tmp_sku_variant" ("skuKey");
  ANALYZE "tmp_sku_variant";

  INSERT INTO public."report_variant_cost" (
    "id", "reportId", "workspaceId", "variantId",
    "salesPriceCents", "cogs", "prepAndLabel", "channelInbound",
    "shippingCost", "inboundWarehouse", "otherCosts"
  )
  SELECT
    public.uuidv7(),
    v_report_id,
    v_workspace_id,
    v."id",
    (v."sellingPrice" + v."shippingCharged"),
    v."cogs",
    v."prepAndLabel",
    v."channelInbound",
    v."shippingCost",
    v."inboundWarehouse",
    v."otherCosts"
  FROM "tmp_sku_variant" tv
  JOIN public."variant" v ON v."id" = tv."variantId"
  ON CONFLICT ("reportId", "variantId") DO NOTHING;

  -- Phase 7: Insert ReportOrderLine rows
  WITH inserted AS (
    INSERT INTO public."report_order_line" (
      "id", "reportId", "workspaceId", "salesChannel", "importId",
      "orderId", "orderDate", "status", "statusKey",
      "productName", "productNameKey", "sku", "skuKey",
      "variantId", "quantity", "priceCents", "discountCents", "incentiveCents", "createdAt"
    )
    SELECT
      public.uuidv7(),
      v_report_id,
      v_workspace_id,
      v_sales_channel,
      p_import_id,
      r."orderId",
      r."orderDate",
      r."status",
      r."statusKey",
      r."productName",
      r."productNameKey",
      r."sku",
      r."skuKey",
      tv."variantId",
      r."quantity",
      r."priceCents",
      r."discountCents",
      CASE WHEN v_sales_channel::text = 'WALMART' THEN r."incentiveCents" ELSE 0 END,
      now()
    FROM public."report_import_row" r
    JOIN "tmp_sku_variant" tv ON tv."skuKey" = r."skuKey"
    WHERE r."importId" = p_import_id
      AND r."rowState" = 'OK'::public."ReportImportRowState"
    ON CONFLICT ("workspaceId", "salesChannel", "orderId", "orderDate", "productNameKey", "skuKey", "statusKey") DO NOTHING
    RETURNING "id"
  )
  SELECT COALESCE(COUNT(*), 0)::int INTO v_imported_rows FROM inserted;

  v_dup_existing_rows := GREATEST(0, v_ok_rows - v_imported_rows);

  -- Phase 8: Delete staging rows and mark COMPLETED
  DELETE FROM public."report_import_row" WHERE "importId" = p_import_id;

  RETURN QUERY
  UPDATE public."report_import"
  SET
    "status" = 'COMPLETED'::public."ReportImportStatus",
    "phase" = 'COMPLETED',
    "duplicateInFileRows" = v_dup_in_file,
    "duplicateExistingRows" = v_dup_existing_rows,
    "importedRows" = v_imported_rows,
    "createdProducts" = v_created_products,
    "createdVariants" = v_created_variants,
    "fulfillmentFallbackRows" = v_fulfillment_fallback_rows,
    "multiPriceSkus" = v_multi_price_skus,
    "finishedAt" = now(),
    "updatedAt" = now()
  WHERE "id" = p_import_id
  RETURNING *;
END;
$$;


CREATE OR REPLACE FUNCTION public.fn_delete_report_order_line(
  p_workspace_id uuid,
  p_report_id uuid,
  p_line_id uuid
)
RETURNS TABLE("outcome" text)
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_status public."ReportStatus";
  v_latest_import text;
  v_deleted_variant_id uuid;
BEGIN
  SELECT "status"
  INTO v_status
  FROM public."report"
  WHERE "id" = p_report_id
    AND "workspaceId" = p_workspace_id
  FOR SHARE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'REPORT_NOT_FOUND'::text;
    RETURN;
  END IF;

  IF v_status <> 'DRAFT'::public."ReportStatus" THEN
    RETURN QUERY SELECT 'NOT_DRAFT'::text;
    RETURN;
  END IF;

  SELECT "status"::text
  INTO v_latest_import
  FROM public."report_import"
  WHERE "reportId" = p_report_id
    AND "workspaceId" = p_workspace_id
  ORDER BY "startedAt" DESC, "id" DESC
  LIMIT 1;

  IF v_latest_import IS DISTINCT FROM 'COMPLETED' THEN
    RETURN QUERY SELECT 'IMPORT_NOT_COMPLETED'::text;
    RETURN;
  END IF;

  DELETE FROM public."report_order_line"
  WHERE "id" = p_line_id
    AND "reportId" = p_report_id
    AND "workspaceId" = p_workspace_id
  RETURNING "variantId" INTO v_deleted_variant_id;

  IF v_deleted_variant_id IS NULL THEN
    RETURN QUERY SELECT 'LINE_NOT_FOUND'::text;
    RETURN;
  END IF;

  DELETE FROM public."report_variant_cost" rvc
  WHERE rvc."reportId" = p_report_id
    AND rvc."variantId" = v_deleted_variant_id
    AND NOT EXISTS (
      SELECT 1
      FROM public."report_order_line" r
      WHERE r."reportId" = rvc."reportId"
        AND r."variantId" = rvc."variantId"
    );

  RETURN QUERY SELECT 'OK'::text;
END;
$$;


CREATE OR REPLACE FUNCTION public.fn_patch_report_variant_cost(
  p_workspace_id uuid,
  p_report_id uuid,
  p_variant_id uuid,
  p_cogs int DEFAULT NULL,
  p_prep_and_label int DEFAULT NULL,
  p_channel_inbound int DEFAULT NULL,
  p_shipping_cost int DEFAULT NULL,
  p_inbound_warehouse int DEFAULT NULL,
  p_other_costs int DEFAULT NULL
)
RETURNS TABLE(
  "outcome" text,
  "salesChannel" text,
  "variantId" uuid,
  "productName" text,
  "variantName" text,
  "sku" text,
  "units" bigint,
  "salesPriceCents" int,
  "cogs" int,
  "prepAndLabel" int,
  "channelInbound" int,
  "shippingCost" int,
  "inboundWarehouse" int,
  "otherCosts" int
)
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_report_status public."ReportStatus";
  v_sales_channel public."SalesChannel";
  v_latest_import text;
  v_has_line boolean;
BEGIN
  SELECT r."status", r."salesChannel"
  INTO v_report_status, v_sales_channel
  FROM public."report" r
  WHERE r."id" = p_report_id
    AND r."workspaceId" = p_workspace_id
  FOR SHARE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'REPORT_NOT_FOUND'::text, NULL::text, NULL::uuid, NULL::text, NULL::text, NULL::text, NULL::bigint, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int;
    RETURN;
  END IF;

  IF v_report_status <> 'DRAFT'::public."ReportStatus" THEN
    RETURN QUERY SELECT 'NOT_DRAFT'::text, v_sales_channel::text, NULL::uuid, NULL::text, NULL::text, NULL::text, NULL::bigint, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int;
    RETURN;
  END IF;

  SELECT li."status"::text
  INTO v_latest_import
  FROM public."report_import" li
  WHERE li."reportId" = p_report_id
    AND li."workspaceId" = p_workspace_id
  ORDER BY li."startedAt" DESC, li."id" DESC
  LIMIT 1;

  IF v_latest_import IS DISTINCT FROM 'COMPLETED' THEN
    RETURN QUERY SELECT 'IMPORT_NOT_COMPLETED'::text, v_sales_channel::text, NULL::uuid, NULL::text, NULL::text, NULL::text, NULL::bigint, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int;
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public."report_order_line" rol
    WHERE rol."reportId" = p_report_id
      AND rol."workspaceId" = p_workspace_id
      AND rol."variantId" = p_variant_id
  ) INTO v_has_line;

  IF NOT v_has_line THEN
    RETURN QUERY SELECT 'VARIANT_NOT_FOUND'::text, v_sales_channel::text, NULL::uuid, NULL::text, NULL::text, NULL::text, NULL::bigint, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int, NULL::int;
    RETURN;
  END IF;

  RETURN QUERY
  WITH updated AS (
    UPDATE public."report_variant_cost" rvc
    SET
      "cogs" = COALESCE(p_cogs, rvc."cogs"),
      "prepAndLabel" = COALESCE(p_prep_and_label, rvc."prepAndLabel"),
      "channelInbound" = COALESCE(p_channel_inbound, rvc."channelInbound"),
      "shippingCost" = COALESCE(p_shipping_cost, rvc."shippingCost"),
      "inboundWarehouse" = COALESCE(p_inbound_warehouse, rvc."inboundWarehouse"),
      "otherCosts" = COALESCE(p_other_costs, rvc."otherCosts")
    WHERE rvc."reportId" = p_report_id
      AND rvc."workspaceId" = p_workspace_id
      AND rvc."variantId" = p_variant_id
    RETURNING
      rvc."variantId",
      rvc."salesPriceCents",
      rvc."cogs",
      rvc."prepAndLabel",
      rvc."channelInbound",
      rvc."shippingCost",
      rvc."inboundWarehouse",
      rvc."otherCosts"
  )
  SELECT
    'OK'::text,
    v_sales_channel::text,
    u."variantId",
    p."name",
    v."name",
    v."sku",
    COALESCE((
      SELECT SUM(
        CASE WHEN r."statusKey" IN ('cancelled', 'canceled')
          THEN -r."quantity"::bigint
          ELSE r."quantity"::bigint
        END
      )
      FROM public."report_order_line" r
      WHERE r."reportId" = p_report_id
        AND r."variantId" = u."variantId"
    ), 0)::bigint,
    u."salesPriceCents",
    u."cogs",
    u."prepAndLabel",
    u."channelInbound",
    u."shippingCost",
    u."inboundWarehouse",
    u."otherCosts"
  FROM updated u
  LEFT JOIN public."variant" v ON v."id" = u."variantId"
  LEFT JOIN public."product" p ON p."id" = v."productId";
END;
$$;


CREATE OR REPLACE FUNCTION public.fn_complete_report(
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
  "doneAt" timestamptz,
  "createdById" uuid,
  "createdAt" timestamptz,
  "updatedAt" timestamptz,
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
    RETURN QUERY SELECT 'REPORT_NOT_FOUND'::text, NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::date, NULL::date, NULL::text, NULL::int, NULL::int, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::timestamptz, NULL::uuid, NULL::timestamptz, NULL::timestamptz, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  IF v_rep."status" <> 'DRAFT'::public."ReportStatus" THEN
    RETURN QUERY SELECT 'ALREADY_COMPLETED'::text, NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::date, NULL::date, NULL::text, NULL::int, NULL::int, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::timestamptz, NULL::uuid, NULL::timestamptz, NULL::timestamptz, NULL::uuid, NULL::text;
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
    RETURN QUERY SELECT 'IMPORT_NOT_COMPLETED'::text, NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::date, NULL::date, NULL::text, NULL::int, NULL::int, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::timestamptz, NULL::uuid, NULL::timestamptz, NULL::timestamptz, NULL::uuid, NULL::text;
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
    RETURN QUERY SELECT 'NO_LINES'::text, NULL::uuid, NULL::uuid, NULL::text, NULL::text, NULL::date, NULL::date, NULL::text, NULL::int, NULL::int, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint, NULL::timestamptz, NULL::uuid, NULL::timestamptz, NULL::timestamptz, NULL::uuid, NULL::text;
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


CREATE OR REPLACE FUNCTION public.fn_delete_report(
  p_workspace_id uuid,
  p_report_id uuid
)
RETURNS TABLE("outcome" text)
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_latest_import text;
BEGIN
  PERFORM 1
  FROM public."report"
  WHERE "id" = p_report_id
    AND "workspaceId" = p_workspace_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'REPORT_NOT_FOUND'::text;
    RETURN;
  END IF;

  SELECT li."status"::text
  INTO v_latest_import
  FROM public."report_import" li
  WHERE li."reportId" = p_report_id
    AND li."workspaceId" = p_workspace_id
  ORDER BY li."startedAt" DESC, li."id" DESC
  LIMIT 1;

  IF v_latest_import IN ('UPLOADING', 'FINALIZING') THEN
    RETURN QUERY SELECT 'IMPORT_IN_PROGRESS'::text;
    RETURN;
  END IF;

  DELETE FROM public."report"
  WHERE "id" = p_report_id
    AND "workspaceId" = p_workspace_id;

  RETURN QUERY SELECT 'OK'::text;
END;
$$;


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
  INSERT INTO public."report_import" (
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
    "id",
    "reportId",
    "workspaceId",
    "status"::text,
    "phase",
    "totalRows",
    "processedRows",
    "invalidRows",
    "duplicateInFileRows",
    "duplicateExistingRows",
    "skippedRows",
    "importedRows",
    "blankSkuRows",
    "createdProducts",
    "createdVariants",
    "fulfillmentFallbackRows",
    "multiPriceSkus",
    "statusCounts",
    "errorSamples",
    "errorCounts",
    "failureCode",
    "failureMessage",
    "startedAt",
    "finishedAt",
    "updatedAt";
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
