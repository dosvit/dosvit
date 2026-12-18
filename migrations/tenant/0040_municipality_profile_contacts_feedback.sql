CREATE TYPE "public"."municipality_feedback_status" AS ENUM('new', 'processed');--> statement-breakpoint
CREATE TABLE "municipality_feedback" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"email" varchar(254) NOT NULL,
	"subject" varchar(100) NOT NULL,
	"message" text NOT NULL,
	"status" "municipality_feedback_status" NOT NULL,
	"staff_comment" text NOT NULL,
	"submission_request_id" varchar(200) NOT NULL,
	"submitted_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "municipality_feedback_message_size_check" CHECK (length("municipality_feedback"."message") between 1 and 5000),
	CONSTRAINT "municipality_feedback_comment_size_check" CHECK (length("municipality_feedback"."staff_comment") <= 20000),
	CONSTRAINT "municipality_feedback_updated_after_submission_check" CHECK ("municipality_feedback"."updated_at" >= "municipality_feedback"."submitted_at")
);
--> statement-breakpoint
CREATE TABLE "municipality_feedback_attachments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"feedback_id" uuid NOT NULL,
	"stored_object_id" uuid NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "municipality_feedback_attachment_sort_check" CHECK ("municipality_feedback_attachments"."sort_order" between 0 and 2)
);
--> statement-breakpoint
CREATE TABLE "municipality_hotline_contacts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"municipality_id" uuid NOT NULL,
	"phone" varchar(40) NOT NULL,
	"comment" varchar(300),
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "municipality_hotline_contacts_sort_check" CHECK ("municipality_hotline_contacts"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "municipality_office_hours" (
	"id" uuid PRIMARY KEY NOT NULL,
	"municipality_id" uuid NOT NULL,
	"days" varchar(100) NOT NULL,
	"work_hours" varchar(100) NOT NULL,
	"break_hours" varchar(100),
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "municipality_office_hours_sort_check" CHECK ("municipality_office_hours"."sort_order" >= 0)
);
--> statement-breakpoint
ALTER TABLE "municipality_profiles" ADD COLUMN "region_name" varchar(200);--> statement-breakpoint
ALTER TABLE "municipality_profiles" ADD COLUMN "administrative_center_name" varchar(200);--> statement-breakpoint
ALTER TABLE "municipality_profiles" ADD COLUMN "edrpou" varchar(8);--> statement-breakpoint
ALTER TABLE "municipality_profiles" ADD COLUMN "koatuu" varchar(20);--> statement-breakpoint
ALTER TABLE "municipality_profiles" ADD COLUMN "contacts_title" varchar(255);--> statement-breakpoint
ALTER TABLE "municipality_profiles" ADD COLUMN "contacts_enabled" boolean;--> statement-breakpoint
UPDATE "municipality_profiles"
SET
	"contacts_title" = "short_name",
	"contacts_enabled" = true
WHERE "contacts_title" IS NULL OR "contacts_enabled" IS NULL;--> statement-breakpoint
ALTER TABLE "municipality_profiles" ALTER COLUMN "contacts_title" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "municipality_profiles" ALTER COLUMN "contacts_enabled" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "municipality_profiles" ADD COLUMN "hotline_description" varchar(500);--> statement-breakpoint
ALTER TABLE "municipality_profiles" ADD COLUMN "facebook_url" varchar(2048);--> statement-breakpoint
ALTER TABLE "municipality_profiles" ADD COLUMN "twitter_url" varchar(2048);--> statement-breakpoint
ALTER TABLE "municipality_profiles" ADD COLUMN "youtube_url" varchar(2048);--> statement-breakpoint
ALTER TABLE "municipality_profiles" ADD COLUMN "instagram_url" varchar(2048);--> statement-breakpoint
ALTER TABLE "municipality_feedback_attachments" ADD CONSTRAINT "municipality_feedback_attachments_feedback_id_municipality_feedback_id_fk" FOREIGN KEY ("feedback_id") REFERENCES "public"."municipality_feedback"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "municipality_feedback_attachments" ADD CONSTRAINT "municipality_feedback_attachments_stored_object_id_stored_objects_id_fk" FOREIGN KEY ("stored_object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "municipality_hotline_contacts" ADD CONSTRAINT "municipality_hotline_contacts_municipality_id_municipality_profiles_municipality_id_fk" FOREIGN KEY ("municipality_id") REFERENCES "public"."municipality_profiles"("municipality_id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "municipality_office_hours" ADD CONSTRAINT "municipality_office_hours_municipality_id_municipality_profiles_municipality_id_fk" FOREIGN KEY ("municipality_id") REFERENCES "public"."municipality_profiles"("municipality_id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "municipality_feedback_request_unique" ON "municipality_feedback" USING btree ("submission_request_id");--> statement-breakpoint
CREATE INDEX "municipality_feedback_inbox_index" ON "municipality_feedback" USING btree ("status","submitted_at","id");--> statement-breakpoint
CREATE INDEX "municipality_feedback_email_index" ON "municipality_feedback" USING btree ("email");--> statement-breakpoint
CREATE UNIQUE INDEX "municipality_feedback_attachment_object_unique" ON "municipality_feedback_attachments" USING btree ("stored_object_id");--> statement-breakpoint
CREATE UNIQUE INDEX "municipality_feedback_attachment_order_unique" ON "municipality_feedback_attachments" USING btree ("feedback_id","sort_order");--> statement-breakpoint
CREATE INDEX "municipality_feedback_attachment_feedback_index" ON "municipality_feedback_attachments" USING btree ("feedback_id","sort_order");--> statement-breakpoint
CREATE INDEX "municipality_hotline_contacts_order_index" ON "municipality_hotline_contacts" USING btree ("municipality_id","sort_order","id");--> statement-breakpoint
CREATE INDEX "municipality_office_hours_order_index" ON "municipality_office_hours" USING btree ("municipality_id","sort_order","id");--> statement-breakpoint
ALTER TABLE "municipality_profiles" ADD CONSTRAINT "municipality_profiles_edrpou_check" CHECK ("municipality_profiles"."edrpou" is null or "municipality_profiles"."edrpou" ~ '^[0-9]{8}$');--> statement-breakpoint
ALTER TABLE "municipality_profiles" ADD CONSTRAINT "municipality_profiles_koatuu_check" CHECK ("municipality_profiles"."koatuu" is null or "municipality_profiles"."koatuu" ~ '^[0-9]{5,20}$');--> statement-breakpoint
ALTER TABLE "municipality_profiles" ADD CONSTRAINT "municipality_profiles_updated_after_created_check" CHECK ("municipality_profiles"."updated_at" >= "municipality_profiles"."created_at");
