CREATE TYPE "public"."economic_profile_section_key" AS ENUM('general', 'description', 'strategy', 'land-resources', 'population', 'workforce', 'markets', 'economic-base', 'environment', 'quality-of-life', 'transport', 'utilities');--> statement-breakpoint
CREATE TABLE "economic_profile_assets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"section_key" "economic_profile_section_key" NOT NULL,
	"item_key" text NOT NULL,
	"role" text NOT NULL,
	"position" integer NOT NULL,
	"stored_object_id" uuid NOT NULL,
	"alt" text,
	"caption" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "economic_profile_assets_item_key_check" CHECK (length(btrim("economic_profile_assets"."item_key")) between 1 and 200
        and "economic_profile_assets"."item_key" = btrim("economic_profile_assets"."item_key")),
	CONSTRAINT "economic_profile_assets_role_check" CHECK (length(btrim("economic_profile_assets"."role")) between 1 and 80
        and "economic_profile_assets"."role" = btrim("economic_profile_assets"."role")),
	CONSTRAINT "economic_profile_assets_position_check" CHECK ("economic_profile_assets"."position" between 0 and 1000000),
	CONSTRAINT "economic_profile_assets_alt_check" CHECK ("economic_profile_assets"."alt" is null or length("economic_profile_assets"."alt") <= 500),
	CONSTRAINT "economic_profile_assets_caption_check" CHECK ("economic_profile_assets"."caption" is null or length("economic_profile_assets"."caption") <= 1000)
);
--> statement-breakpoint
CREATE TABLE "economic_profile_sections" (
	"key" "economic_profile_section_key" PRIMARY KEY NOT NULL,
	"payload_version" smallint NOT NULL,
	"payload" jsonb NOT NULL,
	"is_visible" boolean NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "economic_profile_sections_payload_version_check" CHECK ("economic_profile_sections"."payload_version" = 1),
	CONSTRAINT "economic_profile_sections_payload_object_check" CHECK (jsonb_typeof("economic_profile_sections"."payload") = 'object'),
	CONSTRAINT "economic_profile_sections_payload_kind_check" CHECK ("economic_profile_sections"."payload" ? 'kind'
        and jsonb_typeof("economic_profile_sections"."payload" -> 'kind') = 'string'
        and "economic_profile_sections"."payload" ->> 'kind' = "economic_profile_sections"."key"::text),
	CONSTRAINT "economic_profile_sections_revision_check" CHECK ("economic_profile_sections"."revision" > 0)
);
--> statement-breakpoint
ALTER TABLE "economic_profile_assets" ADD CONSTRAINT "economic_profile_assets_section_key_economic_profile_sections_key_fk" FOREIGN KEY ("section_key") REFERENCES "public"."economic_profile_sections"("key") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "economic_profile_assets" ADD CONSTRAINT "economic_profile_assets_stored_object_id_stored_objects_id_fk" FOREIGN KEY ("stored_object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "economic_profile_assets_slot_unique" ON "economic_profile_assets" USING btree ("section_key","item_key","role","position");--> statement-breakpoint
CREATE INDEX "economic_profile_assets_section_item_index" ON "economic_profile_assets" USING btree ("section_key","item_key","id");--> statement-breakpoint
CREATE INDEX "economic_profile_assets_object_index" ON "economic_profile_assets" USING btree ("stored_object_id","id");