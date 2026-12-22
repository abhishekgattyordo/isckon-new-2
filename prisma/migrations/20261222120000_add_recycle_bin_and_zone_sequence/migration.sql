-- AlterTable warehouse_zones to persist facility & climate metadata
ALTER TABLE "warehouse_zones" ADD COLUMN IF NOT EXISTS "warehouse_name" TEXT;
ALTER TABLE "warehouse_zones" ADD COLUMN IF NOT EXISTS "temp_type" TEXT DEFAULT 'ambient';
ALTER TABLE "warehouse_zones" ADD COLUMN IF NOT EXISTS "aisles_count" INTEGER DEFAULT 4;
ALTER TABLE "warehouse_zones" ADD COLUMN IF NOT EXISTS "shelves_per_aisle" INTEGER DEFAULT 4;
ALTER TABLE "warehouse_zones" ADD COLUMN IF NOT EXISTS "location" TEXT;

-- CreateTable code_sequences for atomic non-reusable sequential codes (e.g., ZONE-001, ZONE-002)
CREATE TABLE IF NOT EXISTS "code_sequences" (
    "key" TEXT NOT NULL,
    "last_number" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "code_sequences_pkey" PRIMARY KEY ("key")
);

-- Initialize warehouse_zone sequence based on any existing ZONE-NNN codes
INSERT INTO "code_sequences" ("key", "last_number", "updated_at")
VALUES (
    'warehouse_zone',
    COALESCE(
        (
            SELECT MAX(CAST(SUBSTRING("code" FROM '([0-9]+)$') AS INTEGER))
            FROM "warehouse_zones"
            WHERE "code" ~ '^ZONE-[0-9]+$'
        ),
        0
    ),
    CURRENT_TIMESTAMP
)
ON CONFLICT ("key") DO NOTHING;

-- CreateTable recycle_bin
CREATE TABLE IF NOT EXISTS "recycle_bin" (
    "id" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "entity_name" TEXT NOT NULL,
    "deleted_data" JSONB NOT NULL,
    "deleted_by" TEXT NOT NULL,
    "deleted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recycle_bin_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "recycle_bin_entity_type_entity_id_key" ON "recycle_bin"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "recycle_bin_entity_type_deleted_at_idx" ON "recycle_bin"("entity_type", "deleted_at");
