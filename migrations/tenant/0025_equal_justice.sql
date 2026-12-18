CREATE TABLE "member_profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"actor_id" uuid NOT NULL,
	"birth_date" date,
	"registration_address" jsonb,
	"living_address" jsonb,
	"social_status" text,
	"preferential_category" text,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "member_profiles_birth_date_check" CHECK ("member_profiles"."birth_date" is null or "member_profiles"."birth_date" >= date '1900-01-01'),
	CONSTRAINT "member_profiles_registration_address_object_check" CHECK ("member_profiles"."registration_address" is null or jsonb_typeof("member_profiles"."registration_address") = 'object'),
	CONSTRAINT "member_profiles_living_address_object_check" CHECK ("member_profiles"."living_address" is null or jsonb_typeof("member_profiles"."living_address") = 'object'),
	CONSTRAINT "member_profiles_social_status_check" CHECK ("member_profiles"."social_status" is null or (length(btrim("member_profiles"."social_status")) between 1 and 300 and "member_profiles"."social_status" = btrim("member_profiles"."social_status"))),
	CONSTRAINT "member_profiles_preferential_category_check" CHECK ("member_profiles"."preferential_category" is null or (length(btrim("member_profiles"."preferential_category")) between 1 and 300 and "member_profiles"."preferential_category" = btrim("member_profiles"."preferential_category"))),
	CONSTRAINT "member_profiles_revision_check" CHECK ("member_profiles"."revision" between 0 and 2147483647),
	CONSTRAINT "member_profiles_timestamps_check" CHECK ("member_profiles"."updated_at" >= "member_profiles"."created_at")
);
--> statement-breakpoint
ALTER TABLE "member_profiles" ADD CONSTRAINT "member_profiles_actor_id_tenant_actors_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."tenant_actors"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "member_profiles_actor_unique" ON "member_profiles" USING btree ("actor_id");--> statement-breakpoint
CREATE INDEX "member_profiles_updated_index" ON "member_profiles" USING btree ("updated_at","id");