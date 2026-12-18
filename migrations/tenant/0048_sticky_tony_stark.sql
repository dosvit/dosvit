CREATE TABLE "staff_profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"actor_id" uuid NOT NULL,
	"position" text,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "staff_profiles_position_check" CHECK ("staff_profiles"."position" is null or (length(btrim("staff_profiles"."position")) between 1 and 300 and "staff_profiles"."position" = btrim("staff_profiles"."position"))),
	CONSTRAINT "staff_profiles_revision_check" CHECK ("staff_profiles"."revision" between 0 and 2147483647),
	CONSTRAINT "staff_profiles_timestamps_check" CHECK ("staff_profiles"."updated_at" >= "staff_profiles"."created_at")
);
--> statement-breakpoint
ALTER TABLE "staff_profiles" ADD CONSTRAINT "staff_profiles_actor_id_tenant_actors_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."tenant_actors"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "staff_profiles_actor_unique" ON "staff_profiles" USING btree ("actor_id");--> statement-breakpoint
CREATE INDEX "staff_profiles_updated_index" ON "staff_profiles" USING btree ("updated_at","id");