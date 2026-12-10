ALTER TABLE "claim" ADD COLUMN "sub_claim_texts" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
UPDATE "claim" SET "sub_claim_texts" = ARRAY(SELECT s.text FROM (SELECT t.text, min(t.id) AS first_id FROM (SELECT c.id, regexp_replace(c.text, '^\s+|\s+$', '', 'g') AS text FROM "claim" c WHERE c.parent_id = "claim".id AND c.id <> "claim".id) t WHERE t.text <> '' GROUP BY t.text ORDER BY first_id LIMIT 8) s ORDER BY s.first_id);--> statement-breakpoint
ALTER TABLE "claim" DROP CONSTRAINT "claim_parent_id_claim_id_fk";
--> statement-breakpoint
ALTER TABLE "claim" DROP COLUMN "parent_id";
