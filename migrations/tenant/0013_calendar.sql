CREATE TYPE "public"."calendar_event_state" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TABLE "calendar_event_attachments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"object_id" uuid NOT NULL,
	"title" varchar(300),
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "calendar_event_attachments_title_check" CHECK ("calendar_event_attachments"."title" is null or (length(btrim("calendar_event_attachments"."title")) > 0 and "calendar_event_attachments"."title" = btrim("calendar_event_attachments"."title"))),
	CONSTRAINT "calendar_event_attachments_sort_check" CHECK ("calendar_event_attachments"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "calendar_event_gallery_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"event_id" uuid NOT NULL,
	"object_id" uuid NOT NULL,
	"caption" varchar(300),
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "calendar_event_gallery_caption_check" CHECK ("calendar_event_gallery_items"."caption" is null or (length(btrim("calendar_event_gallery_items"."caption")) > 0 and "calendar_event_gallery_items"."caption" = btrim("calendar_event_gallery_items"."caption"))),
	CONSTRAINT "calendar_event_gallery_sort_check" CHECK ("calendar_event_gallery_items"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "calendar_event_tag_links" (
	"event_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "calendar_event_tag_links_primary" PRIMARY KEY("event_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "calendar_event_tags" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" varchar(300) NOT NULL,
	"label" varchar(100) NOT NULL,
	"color" varchar(7) NOT NULL,
	"is_active" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "calendar_event_tags_slug_check" CHECK ("calendar_event_tags"."slug" = lower(btrim("calendar_event_tags"."slug")) and "calendar_event_tags"."slug" ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'),
	CONSTRAINT "calendar_event_tags_label_check" CHECK (length(btrim("calendar_event_tags"."label")) > 0 and "calendar_event_tags"."label" = btrim("calendar_event_tags"."label")),
	CONSTRAINT "calendar_event_tags_color_check" CHECK ("calendar_event_tags"."color" ~ '^#[0-9a-f]{6}$')
);
--> statement-breakpoint
CREATE TABLE "calendar_event_types" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" varchar(300) NOT NULL,
	"label" varchar(100) NOT NULL,
	"color" varchar(7) NOT NULL,
	"is_active" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "calendar_event_types_slug_check" CHECK ("calendar_event_types"."slug" = lower(btrim("calendar_event_types"."slug")) and "calendar_event_types"."slug" ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'),
	CONSTRAINT "calendar_event_types_label_check" CHECK (length(btrim("calendar_event_types"."label")) > 0 and "calendar_event_types"."label" = btrim("calendar_event_types"."label")),
	CONSTRAINT "calendar_event_types_color_check" CHECK ("calendar_event_types"."color" ~ '^#[0-9a-f]{6}$')
);
--> statement-breakpoint
CREATE TABLE "calendar_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"state" "calendar_event_state" NOT NULL,
	"slug" varchar(300) NOT NULL,
	"type_id" uuid NOT NULL,
	"sort_order" integer,
	"title" varchar(100) NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"community_structure_unit_id" uuid,
	"enterprise_id" uuid,
	"territorial_unit_id" uuid,
	"address" jsonb,
	"registration_url" varchar(2048),
	"body_json" jsonb NOT NULL,
	"body_html" text NOT NULL,
	"cover_object_id" uuid,
	"news_tag_id" uuid,
	"document_tag_id" uuid,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "calendar_events_slug_check" CHECK ("calendar_events"."slug" = lower(btrim("calendar_events"."slug")) and "calendar_events"."slug" ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'),
	CONSTRAINT "calendar_events_title_check" CHECK (length(btrim("calendar_events"."title")) > 0 and "calendar_events"."title" = btrim("calendar_events"."title")),
	CONSTRAINT "calendar_events_interval_check" CHECK ("calendar_events"."end_at" >= "calendar_events"."start_at"),
	CONSTRAINT "calendar_events_organizer_check" CHECK (not ("calendar_events"."community_structure_unit_id" is not null and "calendar_events"."enterprise_id" is not null)),
	CONSTRAINT "calendar_events_archive_state_check" CHECK ((
        ("calendar_events"."state" = 'archived' and "calendar_events"."archived_at" is not null)
        or
        ("calendar_events"."state" <> 'archived' and "calendar_events"."archived_at" is null)
      )),
	CONSTRAINT "calendar_events_body_check" CHECK (jsonb_typeof("calendar_events"."body_json") = 'object'),
	CONSTRAINT "calendar_events_html_size_check" CHECK (octet_length("calendar_events"."body_html") <= 1000000)
);
--> statement-breakpoint
ALTER TABLE "calendar_event_attachments" ADD CONSTRAINT "calendar_event_attachments_event_id_calendar_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."calendar_events"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "calendar_event_attachments" ADD CONSTRAINT "calendar_event_attachments_object_id_stored_objects_id_fk" FOREIGN KEY ("object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "calendar_event_gallery_items" ADD CONSTRAINT "calendar_event_gallery_items_event_id_calendar_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."calendar_events"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "calendar_event_gallery_items" ADD CONSTRAINT "calendar_event_gallery_items_object_id_stored_objects_id_fk" FOREIGN KEY ("object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "calendar_event_tag_links" ADD CONSTRAINT "calendar_event_tag_links_event_id_calendar_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."calendar_events"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "calendar_event_tag_links" ADD CONSTRAINT "calendar_event_tag_links_tag_id_calendar_event_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."calendar_event_tags"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_type_id_calendar_event_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."calendar_event_types"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_community_structure_unit_id_community_structure_units_id_fk" FOREIGN KEY ("community_structure_unit_id") REFERENCES "public"."community_structure_units"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_enterprise_id_enterprises_id_fk" FOREIGN KEY ("enterprise_id") REFERENCES "public"."enterprises"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_cover_object_id_stored_objects_id_fk" FOREIGN KEY ("cover_object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_news_tag_id_news_tags_id_fk" FOREIGN KEY ("news_tag_id") REFERENCES "public"."news_tags"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_document_tag_id_document_tags_id_fk" FOREIGN KEY ("document_tag_id") REFERENCES "public"."document_tags"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "calendar_event_attachments_order_unique" ON "calendar_event_attachments" USING btree ("event_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "calendar_event_gallery_order_unique" ON "calendar_event_gallery_items" USING btree ("event_id","sort_order");--> statement-breakpoint
CREATE INDEX "calendar_event_tag_links_tag_index" ON "calendar_event_tag_links" USING btree ("tag_id","event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "calendar_event_tags_slug_unique" ON "calendar_event_tags" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "calendar_event_tags_active_label_index" ON "calendar_event_tags" USING btree ("is_active","label","id");--> statement-breakpoint
CREATE UNIQUE INDEX "calendar_event_types_slug_unique" ON "calendar_event_types" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "calendar_event_types_active_label_index" ON "calendar_event_types" USING btree ("is_active","label","id");--> statement-breakpoint
CREATE UNIQUE INDEX "calendar_events_slug_unique" ON "calendar_events" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "calendar_events_public_interval_index" ON "calendar_events" USING btree ("state","start_at","end_at","id");--> statement-breakpoint
CREATE INDEX "calendar_events_type_interval_index" ON "calendar_events" USING btree ("type_id","state","start_at","id");--> statement-breakpoint
CREATE INDEX "calendar_events_territorial_interval_index" ON "calendar_events" USING btree ("territorial_unit_id","state","start_at","id");--> statement-breakpoint
CREATE INDEX "calendar_events_admin_index" ON "calendar_events" USING btree ("state","updated_at","id");
