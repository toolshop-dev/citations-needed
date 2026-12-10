ALTER TABLE "users" ADD COLUMN "external_key" text;--> statement-breakpoint
UPDATE "users" SET "external_key" = "username";--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "external_key" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_external_key_unique" UNIQUE("external_key");--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "username";
