-- CreateTable
CREATE TABLE IF NOT EXISTS "sales_tags" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "discount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "badge_color" TEXT,
    "category" TEXT,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_tags_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "sales_tags_name_key" ON "sales_tags"("name");

-- Seed default required Standard Retail tag in PostgreSQL
INSERT INTO "sales_tags" ("id", "name", "discount", "badge_color", "category", "is_default")
VALUES (
    'tag-standard-retail',
    'Standard Retail',
    0,
    'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    'Retail',
    true
)
ON CONFLICT ("name") DO NOTHING;
