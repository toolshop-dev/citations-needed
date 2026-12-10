ALTER TABLE "claim" ADD COLUMN "sub_claim_texts" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
UPDATE "claim" SET "sub_claim_texts" = ARRAY(SELECT s.text FROM (SELECT c.text, min(c.id) AS first_id FROM "claim" c WHERE c.parent_id = "claim".id AND c.id <> "claim".id GROUP BY c.text ORDER BY first_id LIMIT 8) s ORDER BY s.first_id);--> statement-breakpoint
ALTER TABLE "claim" DROP CONSTRAINT "claim_parent_id_claim_id_fk";
--> statement-breakpoint
ALTER TABLE "claim" DROP COLUMN "parent_id";
