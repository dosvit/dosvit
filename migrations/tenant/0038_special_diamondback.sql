CREATE TABLE "public_discussion_content_objects" (
	"owner_kind" varchar(20) NOT NULL,
	"owner_id" varchar(200) NOT NULL,
	"object_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "public_discussion_content_objects_primary" PRIMARY KEY("owner_kind","owner_id","position"),
	CONSTRAINT "public_discussion_content_objects_owner_kind_check" CHECK ("public_discussion_content_objects"."owner_kind" in ('about', 'act-intro', 'section', 'consultation')),
	CONSTRAINT "public_discussion_content_objects_owner_id_check" CHECK (length(btrim("public_discussion_content_objects"."owner_id")) between 1 and 200 and "public_discussion_content_objects"."owner_id" = btrim("public_discussion_content_objects"."owner_id")),
	CONSTRAINT "public_discussion_content_objects_position_check" CHECK ("public_discussion_content_objects"."position" between 0 and 1000000)
);
--> statement-breakpoint
ALTER TABLE "public_discussion_acts" ADD COLUMN "source_html_sha256" varchar(64);--> statement-breakpoint
ALTER TABLE "public_discussion_consultations" ADD COLUMN "source_html_sha256" varchar(64);--> statement-breakpoint
ALTER TABLE "public_discussion_sections" ADD COLUMN "source_html_sha256" varchar(64);--> statement-breakpoint
ALTER TABLE "public_discussions_settings" ADD COLUMN "source_html_sha256" varchar(64);--> statement-breakpoint
ALTER TABLE "public_discussion_content_objects" ADD CONSTRAINT "public_discussion_content_objects_object_id_stored_objects_id_fk" FOREIGN KEY ("object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "public_discussion_content_objects_object_index" ON "public_discussion_content_objects" USING btree ("object_id","owner_kind","owner_id");--> statement-breakpoint
ALTER TABLE "public_discussion_acts" ADD CONSTRAINT "public_discussion_acts_source_html_sha256_check" CHECK ("public_discussion_acts"."source_html_sha256" is null or "public_discussion_acts"."source_html_sha256" ~ '^[0-9a-f]{64}$');--> statement-breakpoint
ALTER TABLE "public_discussion_consultations" ADD CONSTRAINT "public_discussion_consultations_source_html_sha256_check" CHECK ("public_discussion_consultations"."source_html_sha256" is null or "public_discussion_consultations"."source_html_sha256" ~ '^[0-9a-f]{64}$');--> statement-breakpoint
ALTER TABLE "public_discussion_sections" ADD CONSTRAINT "public_discussion_sections_source_html_sha256_check" CHECK ("public_discussion_sections"."source_html_sha256" is null or "public_discussion_sections"."source_html_sha256" ~ '^[0-9a-f]{64}$');--> statement-breakpoint
ALTER TABLE "public_discussions_settings" ADD CONSTRAINT "public_discussions_settings_source_html_sha256_check" CHECK ("public_discussions_settings"."source_html_sha256" is null or "public_discussions_settings"."source_html_sha256" ~ '^[0-9a-f]{64}$');
