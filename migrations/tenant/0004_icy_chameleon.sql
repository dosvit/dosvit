CREATE TABLE "legacy_identity_mappings" (
	"mapping_key" text PRIMARY KEY NOT NULL,
	"scope_id" text NOT NULL,
	"target_id" uuid NOT NULL,
	"entity_type" varchar(80) NOT NULL,
	"legacy_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "legacy_migration_checkpoints" (
	"scope_id" text PRIMARY KEY NOT NULL,
	"manifest_checksum" varchar(64) NOT NULL,
	"revision" integer NOT NULL,
	"status" varchar(20) NOT NULL,
	"cursor" text,
	"extracted_record_count" integer NOT NULL,
	"loaded_record_count" integer NOT NULL,
	"source_checksum" varchar(64) NOT NULL,
	"target_checksum" varchar(64) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "legacy_identity_mappings_target_unique" ON "legacy_identity_mappings" USING btree ("scope_id","target_id");--> statement-breakpoint
CREATE INDEX "legacy_identity_mappings_scope_index" ON "legacy_identity_mappings" USING btree ("scope_id");--> statement-breakpoint
CREATE INDEX "legacy_migration_checkpoints_status_index" ON "legacy_migration_checkpoints" USING btree ("status");