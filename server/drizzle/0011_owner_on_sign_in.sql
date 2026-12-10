ALTER TABLE "users" ALTER COLUMN "workos_user_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "external_key";
