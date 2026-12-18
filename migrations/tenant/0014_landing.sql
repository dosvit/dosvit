CREATE TYPE "public"."landing_content_surface" AS ENUM('cover', 'separate');--> statement-breakpoint
CREATE TYPE "public"."landing_contribution_key" AS ENUM('documents.latest-documents', 'news.latest-news', 'services.latest-services', 'calendar.latest-events', 'links.external-links', 'survey.latest-surveys', 'pb-integration.participation-budget');--> statement-breakpoint
CREATE TYPE "public"."landing_cover_mode" AS ENUM('single', 'slider', 'video');--> statement-breakpoint
CREATE TYPE "public"."landing_emblem_alignment" AS ENUM('left', 'center');--> statement-breakpoint
CREATE TYPE "public"."landing_emblem_size" AS ENUM('hidden', 'small', 'medium', 'large');--> statement-breakpoint
CREATE TYPE "public"."landing_informer_size" AS ENUM('small', 'medium', 'large');--> statement-breakpoint
CREATE TYPE "public"."landing_shortcut_corner" AS ENUM('sharp', 'medium', 'rounded');--> statement-breakpoint
CREATE TYPE "public"."landing_shortcut_shape" AS ENUM('square', 'rectangular');--> statement-breakpoint
CREATE TYPE "public"."landing_shortcut_size" AS ENUM('small', 'large');--> statement-breakpoint
CREATE TYPE "public"."landing_title_size" AS ENUM('small', 'medium', 'large');--> statement-breakpoint
CREATE TABLE "landing_gallery_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"object_id" uuid NOT NULL,
	"alt_text" varchar(300),
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "landing_gallery_alt_text_check" CHECK ("landing_gallery_items"."alt_text" is null
        or (length(btrim("landing_gallery_items"."alt_text")) > 0
          and "landing_gallery_items"."alt_text" = btrim("landing_gallery_items"."alt_text"))),
	CONSTRAINT "landing_gallery_order_check" CHECK ("landing_gallery_items"."sort_order" between 0 and 3)
);
--> statement-breakpoint
CREATE TABLE "landing_informers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"value" varchar(6) NOT NULL,
	"title" varchar(70) NOT NULL,
	"description" varchar(90),
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "landing_informers_content_check" CHECK (length(btrim("landing_informers"."value")) > 0
        and "landing_informers"."value" = btrim("landing_informers"."value")
        and length(btrim("landing_informers"."title")) > 0
        and "landing_informers"."title" = btrim("landing_informers"."title")
        and ("landing_informers"."description" is null
          or (length(btrim("landing_informers"."description")) > 0
            and "landing_informers"."description" = btrim("landing_informers"."description")))),
	CONSTRAINT "landing_informers_order_check" CHECK ("landing_informers"."sort_order" between 0 and 5)
);
--> statement-breakpoint
CREATE TABLE "landing_partners" (
	"id" uuid PRIMARY KEY NOT NULL,
	"logo_object_id" uuid NOT NULL,
	"label" varchar(200) NOT NULL,
	"url" varchar(2048) NOT NULL,
	"is_active" boolean NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "landing_partners_label_check" CHECK (length(btrim("landing_partners"."label")) > 0 and "landing_partners"."label" = btrim("landing_partners"."label")),
	CONSTRAINT "landing_partners_url_check" CHECK ("landing_partners"."url" ~ '^https?://[^/\\]+'),
	CONSTRAINT "landing_partners_order_check" CHECK ("landing_partners"."sort_order" between 0 and 999)
);
--> statement-breakpoint
CREATE TABLE "landing_sections" (
	"id" uuid PRIMARY KEY NOT NULL,
	"contribution_key" "landing_contribution_key" NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "landing_sections_order_check" CHECK ("landing_sections"."sort_order" between 0 and 6)
);
--> statement-breakpoint
CREATE TABLE "landing_settings" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"emblem_size" "landing_emblem_size" NOT NULL,
	"title_size" "landing_title_size" NOT NULL,
	"emblem_alignment" "landing_emblem_alignment" NOT NULL,
	"identity_surface" "landing_content_surface" NOT NULL,
	"informers_surface" "landing_content_surface" NOT NULL,
	"cover_mode" "landing_cover_mode" NOT NULL,
	"cover_object_id" uuid,
	"show_community_head" boolean NOT NULL,
	"informer_size" "landing_informer_size" NOT NULL,
	"informer_cards_have_background" boolean NOT NULL,
	"welcome_enabled" boolean NOT NULL,
	"welcome_text" varchar(300),
	"shortcut_corner" "landing_shortcut_corner" NOT NULL,
	"shortcut_shape" "landing_shortcut_shape" NOT NULL,
	"shortcut_size" "landing_shortcut_size" NOT NULL,
	"youtube_video_id" varchar(11),
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "landing_settings_singleton_check" CHECK ("landing_settings"."singleton" = true),
	CONSTRAINT "landing_settings_head_alignment_check" CHECK (not ("landing_settings"."emblem_alignment" = 'center' and "landing_settings"."show_community_head")),
	CONSTRAINT "landing_settings_surface_check" CHECK (not ("landing_settings"."identity_surface" = 'separate' and "landing_settings"."informers_surface" = 'separate')),
	CONSTRAINT "landing_settings_shortcut_shape_check" CHECK (("landing_settings"."shortcut_shape" <> 'rectangular' or "landing_settings"."shortcut_size" = 'large')
        and ("landing_settings"."shortcut_size" <> 'small' or "landing_settings"."shortcut_shape" = 'square')),
	CONSTRAINT "landing_settings_welcome_check" CHECK (not "landing_settings"."welcome_enabled"
        or ("landing_settings"."welcome_text" is not null
          and length(btrim("landing_settings"."welcome_text")) > 0
          and "landing_settings"."welcome_text" = btrim("landing_settings"."welcome_text"))),
	CONSTRAINT "landing_settings_video_check" CHECK ("landing_settings"."youtube_video_id" is null
        or "landing_settings"."youtube_video_id" ~ '^[A-Za-z0-9_-]{11}$'),
	CONSTRAINT "landing_settings_video_mode_check" CHECK ("landing_settings"."cover_mode" <> 'video' or "landing_settings"."youtube_video_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "landing_shortcuts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"feature_key" varchar(63) NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "landing_shortcuts_feature_check" CHECK ("landing_shortcuts"."feature_key" ~ '^[a-z][a-z0-9-]{0,62}$'),
	CONSTRAINT "landing_shortcuts_order_check" CHECK ("landing_shortcuts"."sort_order" between 0 and 11)
);
--> statement-breakpoint
CREATE TABLE "landing_useful_links" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" varchar(100) NOT NULL,
	"url" varchar(2048) NOT NULL,
	"is_active" boolean NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "landing_useful_links_title_check" CHECK (length(btrim("landing_useful_links"."title")) > 0 and "landing_useful_links"."title" = btrim("landing_useful_links"."title")),
	CONSTRAINT "landing_useful_links_url_check" CHECK ("landing_useful_links"."url" ~ '^https?://[^/\\]+'),
	CONSTRAINT "landing_useful_links_order_check" CHECK ("landing_useful_links"."sort_order" between 0 and 999)
);
--> statement-breakpoint
ALTER TABLE "landing_gallery_items" ADD CONSTRAINT "landing_gallery_items_object_id_stored_objects_id_fk" FOREIGN KEY ("object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "landing_partners" ADD CONSTRAINT "landing_partners_logo_object_id_stored_objects_id_fk" FOREIGN KEY ("logo_object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "landing_settings" ADD CONSTRAINT "landing_settings_cover_object_id_stored_objects_id_fk" FOREIGN KEY ("cover_object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "landing_gallery_object_unique" ON "landing_gallery_items" USING btree ("object_id");--> statement-breakpoint
CREATE UNIQUE INDEX "landing_gallery_order_unique" ON "landing_gallery_items" USING btree ("sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "landing_informers_order_unique" ON "landing_informers" USING btree ("sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "landing_partners_order_unique" ON "landing_partners" USING btree ("sort_order");--> statement-breakpoint
CREATE INDEX "landing_partners_public_index" ON "landing_partners" USING btree ("is_active","sort_order","id");--> statement-breakpoint
CREATE UNIQUE INDEX "landing_sections_contribution_unique" ON "landing_sections" USING btree ("contribution_key");--> statement-breakpoint
CREATE UNIQUE INDEX "landing_sections_order_unique" ON "landing_sections" USING btree ("sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "landing_shortcuts_feature_unique" ON "landing_shortcuts" USING btree ("feature_key");--> statement-breakpoint
CREATE UNIQUE INDEX "landing_shortcuts_order_unique" ON "landing_shortcuts" USING btree ("sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "landing_useful_links_order_unique" ON "landing_useful_links" USING btree ("sort_order");--> statement-breakpoint
CREATE INDEX "landing_useful_links_public_index" ON "landing_useful_links" USING btree ("is_active","sort_order","id");