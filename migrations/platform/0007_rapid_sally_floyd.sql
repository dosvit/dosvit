CREATE TABLE "legacy_migration_staged_records" (
	"scope_id" text NOT NULL,
	"ordinal" integer NOT NULL,
	"mapping_key" text PRIMARY KEY NOT NULL,
	"target_id" uuid NOT NULL,
	"entity_type" varchar(80) NOT NULL,
	"legacy_id" text NOT NULL,
	"value" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "legacy_migration_staged_records" ADD CONSTRAINT "legacy_migration_staged_records_scope_id_legacy_migration_checkpoints_scope_id_fk" FOREIGN KEY ("scope_id") REFERENCES "public"."legacy_migration_checkpoints"("scope_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "legacy_migration_staged_records_scope_ordinal_unique" ON "legacy_migration_staged_records" USING btree ("scope_id","ordinal");--> statement-breakpoint
CREATE INDEX "legacy_migration_staged_records_scope_index" ON "legacy_migration_staged_records" USING btree ("scope_id");