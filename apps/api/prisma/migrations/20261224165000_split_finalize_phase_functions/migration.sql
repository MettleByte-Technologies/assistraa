-- Phase-level stored functions for live progress updates during report import finalization.

CREATE OR REPLACE FUNCTION public.fn_finalize_begin(
  p_import_id uuid,
  p_tx_timeout_ms int
)
RETURNS TABLE(
  "reportId" uuid,
  "workspaceId" uuid,
  "createdById" uuid,
  "salesChannel" text
)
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
BEGIN
  SELECT ri."reportId", ri."workspaceId", ri."createdById", ri."status", r."salesChannel"
  INTO v_report_id, v_workspace_id, v_created_by_id, v_status, v_sales_channel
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

  RETURN QUERY SELECT v_report_id, v_workspace_id, v_created_by_id, v_sales_channel::text;
END;
$$;


CREATE OR REPLACE FUNCTION public.fn_finalize_phase_dedupe(
  p_import_id uuid
)
RETURNS TABLE(
  "dupInFile" int,
  "okRows" int,
  "multiPriceSkus" int
)
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_dup_in_file int := 0;
  v_ok_rows int := 0;
  v_multi_price_skus int := 0;
BEGIN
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

  RETURN QUERY SELECT v_dup_in_file, v_ok_rows, v_multi_price_skus;
END;
$$;


CREATE OR REPLACE FUNCTION public.fn_finalize_phase_lookups(
  p_import_id uuid,
  p_workspace_id uuid,
  p_created_by_id uuid
)
RETURNS TABLE(
  "unassignedBrandId" uuid,
  "unassignedCategoryId" uuid,
  "unassignedVtId" uuid
)
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_brand_id uuid;
  v_cat_id uuid;
  v_vt_id uuid;
BEGIN
  INSERT INTO public."brand" ("id", "workspaceId", "name", "nameKey", "createdById", "createdAt")
  VALUES (public.uuidv7(), p_workspace_id, 'Unassigned', 'unassigned', p_created_by_id, now())
  ON CONFLICT ("workspaceId", "nameKey") DO NOTHING;
  SELECT "id" INTO v_brand_id FROM public."brand"
  WHERE "workspaceId" = p_workspace_id AND "nameKey" = 'unassigned';

  INSERT INTO public."product_category" ("id", "workspaceId", "name", "nameKey", "createdById", "createdAt")
  VALUES (public.uuidv7(), p_workspace_id, 'Unassigned', 'unassigned', p_created_by_id, now())
  ON CONFLICT ("workspaceId", "nameKey") DO NOTHING;
  SELECT "id" INTO v_cat_id FROM public."product_category"
  WHERE "workspaceId" = p_workspace_id AND "nameKey" = 'unassigned';

  INSERT INTO public."variant_type" ("id", "workspaceId", "name", "nameKey", "createdById", "createdAt")
  VALUES (public.uuidv7(), p_workspace_id, 'Unassigned', 'unassigned', p_created_by_id, now())
  ON CONFLICT ("workspaceId", "nameKey") DO NOTHING;

  INSERT INTO public."variant_type" ("id", "workspaceId", "name", "nameKey", "createdById", "createdAt")
  SELECT
    public.uuidv7(),
    p_workspace_id,
    MIN("variantType"),
    lower("variantType"),
    p_created_by_id,
    now()
  FROM public."report_import_row"
  WHERE "importId" = p_import_id
    AND "rowState" = 'OK'::public."ReportImportRowState"
    AND "variantType" IS NOT NULL
  GROUP BY lower("variantType")
  ON CONFLICT ("workspaceId", "nameKey") DO NOTHING;

  SELECT "id" INTO v_vt_id FROM public."variant_type"
  WHERE "workspaceId" = p_workspace_id AND "nameKey" = 'unassigned';

  IF v_brand_id IS NULL OR v_cat_id IS NULL OR v_vt_id IS NULL THEN
    RAISE EXCEPTION 'Failed to ensure Unassigned lookups' USING ERRCODE = 'P0001';
  END IF;

  RETURN QUERY SELECT v_brand_id, v_cat_id, v_vt_id;
END;
$$;


CREATE OR REPLACE FUNCTION public.fn_finalize_phase_products(
  p_import_id uuid,
  p_workspace_id uuid,
  p_created_by_id uuid,
  p_sales_channel text,
  p_unassigned_brand_id uuid,
  p_unassigned_category_id uuid
)
RETURNS TABLE(
  "createdProducts" int,
  "fulfillmentFallbackRows" int
)
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_needs_name_match boolean := false;
  v_created_products int := 0;
  v_fulfillment_fallback_rows int := 0;
BEGIN
  DROP TABLE IF EXISTS "tmp_unmatched_skus";
  CREATE TEMP TABLE "tmp_unmatched_skus" ON COMMIT DROP AS
  WITH unmatched AS MATERIALIZED (
    SELECT s."skuKey", s."rowCount", s."firstRowNumber"
    FROM "tmp_report_skus" s
    WHERE NOT EXISTS (
      SELECT 1 FROM public."variant" v
      WHERE v."workspaceId" = p_workspace_id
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
  WHERE "workspaceId" = p_workspace_id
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
      WHERE "workspaceId" = p_workspace_id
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
      p_workspace_id,
      p_unassigned_brand_id,
      p_unassigned_category_id,
      m."productName",
      NULL,
      m."effectiveAsin",
      p_sales_channel::public."SalesChannel",
      COALESCE(m."normalizedFulfillment", 'FBM')::public."FulfillmentType",
      ARRAY[]::text[],
      NULL,
      p_created_by_id,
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

  RETURN QUERY SELECT v_created_products, v_fulfillment_fallback_rows;
END;
$$;


CREATE OR REPLACE FUNCTION public.fn_finalize_phase_variants(
  p_workspace_id uuid,
  p_unassigned_vt_id uuid
)
RETURNS int
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_created_variants int := 0;
BEGIN
  WITH mapped_sku AS (
    SELECT
      u."sku",
      u."skuKey",
      u."variantName",
      u."priceCents",
      u."firstRowNumber",
      COALESCE(vt."id", p_unassigned_vt_id) AS "variantTypeId",
      pkm."productId"
    FROM "tmp_unmatched_skus" u
    JOIN "tmp_sku_product_keys" spk ON spk."skuKey" = u."skuKey"
    JOIN "tmp_product_key_map" pkm ON pkm."productKey" = spk."productKey"
    LEFT JOIN public."variant_type" vt
      ON vt."workspaceId" = p_workspace_id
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
    p_workspace_id,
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

  RETURN v_created_variants;
END;
$$;


CREATE OR REPLACE FUNCTION public.fn_finalize_phase_costs(
  p_report_id uuid,
  p_workspace_id uuid
)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  DROP TABLE IF EXISTS "tmp_sku_variant";
  CREATE TEMP TABLE "tmp_sku_variant" ON COMMIT DROP AS
  SELECT
    ds."skuKey",
    v."id" AS "variantId"
  FROM "tmp_report_skus" ds
  JOIN public."variant" v
    ON v."workspaceId" = p_workspace_id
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
    p_report_id,
    p_workspace_id,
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
END;
$$;


CREATE OR REPLACE FUNCTION public.fn_finalize_phase_order_lines(
  p_import_id uuid,
  p_report_id uuid,
  p_workspace_id uuid,
  p_sales_channel text
)
RETURNS int
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_imported_rows int := 0;
BEGIN
  WITH inserted AS (
    INSERT INTO public."report_order_line" (
      "id", "reportId", "workspaceId", "salesChannel", "importId",
      "orderId", "orderDate", "status", "statusKey",
      "productName", "productNameKey", "sku", "skuKey",
      "variantId", "quantity", "priceCents", "discountCents", "incentiveCents", "createdAt"
    )
    SELECT
      public.uuidv7(),
      p_report_id,
      p_workspace_id,
      p_sales_channel::public."SalesChannel",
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
      CASE WHEN p_sales_channel = 'WALMART' THEN r."incentiveCents" ELSE 0 END,
      now()
    FROM public."report_import_row" r
    JOIN "tmp_sku_variant" tv ON tv."skuKey" = r."skuKey"
    WHERE r."importId" = p_import_id
      AND r."rowState" = 'OK'::public."ReportImportRowState"
    ON CONFLICT ("workspaceId", "salesChannel", "orderId", "orderDate", "productNameKey", "skuKey", "statusKey") DO NOTHING
    RETURNING "id"
  )
  SELECT COALESCE(COUNT(*), 0)::int INTO v_imported_rows FROM inserted;

  RETURN v_imported_rows;
END;
$$;


CREATE OR REPLACE FUNCTION public.fn_finalize_phase_cleanup(
  p_import_id uuid,
  p_dup_in_file int,
  p_ok_rows int,
  p_multi_price_skus int,
  p_created_products int,
  p_created_variants int,
  p_fulfillment_fallback_rows int,
  p_imported_rows int
)
RETURNS SETOF public."report_import"
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_dup_existing_rows int := GREATEST(0, p_ok_rows - p_imported_rows);
BEGIN
  DELETE FROM public."report_import_row" WHERE "importId" = p_import_id;

  RETURN QUERY
  UPDATE public."report_import"
  SET
    "status" = 'COMPLETED'::public."ReportImportStatus",
    "phase" = 'COMPLETED',
    "duplicateInFileRows" = p_dup_in_file,
    "duplicateExistingRows" = v_dup_existing_rows,
    "importedRows" = p_imported_rows,
    "createdProducts" = p_created_products,
    "createdVariants" = p_created_variants,
    "fulfillmentFallbackRows" = p_fulfillment_fallback_rows,
    "multiPriceSkus" = p_multi_price_skus,
    "finishedAt" = now(),
    "updatedAt" = now()
  WHERE "id" = p_import_id
  RETURNING *;
END;
$$;
