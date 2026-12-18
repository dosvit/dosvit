CREATE TABLE "legacy_actor_source_mappings" (
	"mapping_key" text PRIMARY KEY NOT NULL,
	"scope_id" text NOT NULL,
	"source_key" varchar(512) NOT NULL,
	"target_actor_id" uuid NOT NULL,
	"manifest_checksum" varchar(64) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "legacy_actor_source_mappings" ADD CONSTRAINT "legacy_actor_source_mappings_target_actor_id_tenant_actors_id_fk" FOREIGN KEY ("target_actor_id") REFERENCES "public"."tenant_actors"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "legacy_actor_source_mappings_source_unique" ON "legacy_actor_source_mappings" USING btree ("scope_id","source_key");--> statement-breakpoint
CREATE INDEX "legacy_actor_source_mappings_target_index" ON "legacy_actor_source_mappings" USING btree ("scope_id","target_actor_id");