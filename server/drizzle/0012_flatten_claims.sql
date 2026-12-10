ALTER TABLE "claim" ADD COLUMN IF NOT EXISTS "sub_claim_texts" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'claim' AND column_name = 'parent_id') THEN
    UPDATE "claim" SET "sub_claim_texts" = ARRAY(SELECT s.text FROM (SELECT t.text, min(t.id) AS first_id FROM (SELECT c.id, regexp_replace(c.text, '^\s+|\s+$', '', 'g') AS text FROM "claim" c WHERE c.parent_id = "claim".id AND c.id <> "claim".id) t WHERE t.text <> '' GROUP BY t.text ORDER BY first_id LIMIT 8) s ORDER BY s.first_id);
    ALTER TABLE "claim" DROP CONSTRAINT IF EXISTS "claim_parent_id_claim_id_fk";
    ALTER TABLE "claim" DROP COLUMN "parent_id";
  END IF;
END $$;
