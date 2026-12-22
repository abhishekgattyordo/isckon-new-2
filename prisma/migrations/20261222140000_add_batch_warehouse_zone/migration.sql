-- AlterTable inventory_batches to track per-zone batch stock allocations
ALTER TABLE "inventory_batches" ADD COLUMN IF NOT EXISTS "warehouse_zone" TEXT;

-- Backfill existing batches from their parent product's warehouse_zone (preferring canonical zone code)
UPDATE "inventory_batches" b
SET "warehouse_zone" = COALESCE(
  (
    SELECT z."code"
    FROM "warehouse_zones" z
    WHERE z."code" = p."warehouse_zone"
       OR z."name" = p."warehouse_zone"
       OR z."id" = p."warehouse_zone"
    LIMIT 1
  ),
  p."warehouse_zone"
)
FROM "products" p
WHERE UPPER(TRIM(b."sku")) = UPPER(TRIM(p."sku"))
  AND (b."warehouse_zone" IS NULL OR TRIM(b."warehouse_zone") = '');

-- CreateIndex
CREATE INDEX IF NOT EXISTS "inventory_batches_sku_warehouse_zone_idx" ON "inventory_batches"("sku", "warehouse_zone");
