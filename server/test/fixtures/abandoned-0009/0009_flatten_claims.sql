ALTER TABLE "claim" ADD COLUMN "sub_claim_texts" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
UPDATE "claim" SET "sub_claim_texts" = ARRAY(SELECT c.text FROM "claim" c WHERE c.parent_id = "claim".id ORDER BY c.id LIMIT 8);--> statement-breakpoint
ALTER TABLE "claim" DROP CONSTRAINT "claim_parent_id_claim_id_fk";
--> statement-breakpoint
ALTER TABLE "claim" DROP COLUMN "parent_id";
