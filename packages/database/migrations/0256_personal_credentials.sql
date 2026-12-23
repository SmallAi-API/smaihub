CREATE TABLE IF NOT EXISTS "personal_credential_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"credential_id" bigint NOT NULL,
	"action" text NOT NULL,
	"grant_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "personal_credential_grants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"credential_id" bigint NOT NULL,
	"credential_version" integer NOT NULL,
	"connector_id" uuid NOT NULL,
	"message_id" text NOT NULL,
	"request_digest" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "personal_credentials" (
	"id" bigint PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"type" text NOT NULL,
	"ciphertext" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "personal_credential_events" DROP CONSTRAINT IF EXISTS "personal_credential_events_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "personal_credential_events" ADD CONSTRAINT "personal_credential_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_credential_grants" DROP CONSTRAINT IF EXISTS "personal_credential_grants_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "personal_credential_grants" ADD CONSTRAINT "personal_credential_grants_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_credential_grants" DROP CONSTRAINT IF EXISTS "personal_credential_grants_credential_id_personal_credentials_id_fk";--> statement-breakpoint
ALTER TABLE "personal_credential_grants" ADD CONSTRAINT "personal_credential_grants_credential_id_personal_credentials_id_fk" FOREIGN KEY ("credential_id") REFERENCES "public"."personal_credentials"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_credential_grants" DROP CONSTRAINT IF EXISTS "personal_credential_grants_connector_id_user_connectors_id_fk";--> statement-breakpoint
ALTER TABLE "personal_credential_grants" ADD CONSTRAINT "personal_credential_grants_connector_id_user_connectors_id_fk" FOREIGN KEY ("connector_id") REFERENCES "public"."user_connectors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_credential_grants" DROP CONSTRAINT IF EXISTS "personal_credential_grants_message_id_message_plugins_id_fk";--> statement-breakpoint
ALTER TABLE "personal_credential_grants" ADD CONSTRAINT "personal_credential_grants_message_id_message_plugins_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."message_plugins"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "personal_credentials" DROP CONSTRAINT IF EXISTS "personal_credentials_user_id_users_id_fk";--> statement-breakpoint
ALTER TABLE "personal_credentials" ADD CONSTRAINT "personal_credentials_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "personal_credential_events_owner_idx" ON "personal_credential_events" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "personal_credential_grants_message_unique" ON "personal_credential_grants" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "personal_credential_grants_owner_credential_idx" ON "personal_credential_grants" USING btree ("user_id","credential_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "personal_credential_grants_connector_idx" ON "personal_credential_grants" USING btree ("connector_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "personal_credentials_owner_key_unique" ON "personal_credentials" USING btree ("user_id","key");
