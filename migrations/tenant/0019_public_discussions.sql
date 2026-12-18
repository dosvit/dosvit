CREATE TYPE "public"."public_discussion_comment_moderation" AS ENUM('visible', 'hidden');--> statement-breakpoint
CREATE TYPE "public"."public_discussion_lifecycle" AS ENUM('draft', 'scheduled', 'open', 'closed', 'archived');--> statement-breakpoint
CREATE TYPE "public"."public_discussion_reaction" AS ENUM('like', 'dislike');--> statement-breakpoint
CREATE TYPE "public"."public_discussion_reference_kind" AS ENUM('community-structure-unit', 'enterprise');--> statement-breakpoint
CREATE TYPE "public"."public_discussion_visibility" AS ENUM('public', 'hidden');--> statement-breakpoint
CREATE TABLE "public_discussion_act_documents" (
	"act_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "public_discussion_act_documents_primary" PRIMARY KEY("act_id","document_id"),
	CONSTRAINT "public_discussion_act_documents_position_check" CHECK ("public_discussion_act_documents"."position" between 0 and 1000000)
);
--> statement-breakpoint
CREATE TABLE "public_discussion_act_reactions" (
	"act_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"reaction" "public_discussion_reaction" NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "public_discussion_act_reactions_primary" PRIMARY KEY("act_id","actor_id")
);
--> statement-breakpoint
CREATE TABLE "public_discussion_act_tags" (
	"act_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "public_discussion_act_tags_primary" PRIMARY KEY("act_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "public_discussion_acts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"legacy_id" varchar(200),
	"title" varchar(200) NOT NULL,
	"lifecycle" "public_discussion_lifecycle" NOT NULL,
	"visibility" "public_discussion_visibility" NOT NULL,
	"intro_json" jsonb NOT NULL,
	"intro_html" text NOT NULL,
	"category_id" uuid NOT NULL,
	"type_id" uuid NOT NULL,
	"author_kind" "public_discussion_reference_kind" NOT NULL,
	"author_community_unit_id" uuid,
	"author_enterprise_id" uuid,
	"initiator_kind" "public_discussion_reference_kind" NOT NULL,
	"initiator_community_unit_id" uuid,
	"initiator_enterprise_id" uuid,
	"opens_at" timestamp with time zone NOT NULL,
	"closes_at" timestamp with time zone NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"archived_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"close_reason" varchar(500),
	CONSTRAINT "public_discussion_acts_title_check" CHECK (length(btrim("public_discussion_acts"."title")) between 1 and 200 and "public_discussion_acts"."title" = btrim("public_discussion_acts"."title")),
	CONSTRAINT "public_discussion_acts_intro_check" CHECK (jsonb_typeof("public_discussion_acts"."intro_json") = 'object' and octet_length("public_discussion_acts"."intro_html") <= 1000000),
	CONSTRAINT "public_discussion_acts_interval_check" CHECK ("public_discussion_acts"."closes_at" > "public_discussion_acts"."opens_at"),
	CONSTRAINT "public_discussion_acts_author_check" CHECK ((
        ("public_discussion_acts"."author_kind" = 'community-structure-unit'
          and "public_discussion_acts"."author_community_unit_id" is not null
          and "public_discussion_acts"."author_enterprise_id" is null)
        or
        ("public_discussion_acts"."author_kind" = 'enterprise'
          and "public_discussion_acts"."author_community_unit_id" is null
          and "public_discussion_acts"."author_enterprise_id" is not null)
      )),
	CONSTRAINT "public_discussion_acts_initiator_check" CHECK ((
        ("public_discussion_acts"."initiator_kind" = 'community-structure-unit'
          and "public_discussion_acts"."initiator_community_unit_id" is not null
          and "public_discussion_acts"."initiator_enterprise_id" is null)
        or
        ("public_discussion_acts"."initiator_kind" = 'enterprise'
          and "public_discussion_acts"."initiator_community_unit_id" is null
          and "public_discussion_acts"."initiator_enterprise_id" is not null)
      )),
	CONSTRAINT "public_discussion_acts_revision_check" CHECK ("public_discussion_acts"."revision" >= 0),
	CONSTRAINT "public_discussion_acts_archive_check" CHECK ((
        ("public_discussion_acts"."lifecycle" = 'archived' and "public_discussion_acts"."archived_at" is not null)
        or
        ("public_discussion_acts"."lifecycle" <> 'archived' and "public_discussion_acts"."archived_at" is null)
      )),
	CONSTRAINT "public_discussion_acts_closed_check" CHECK ("public_discussion_acts"."lifecycle" <> 'closed' or "public_discussion_acts"."closed_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "public_discussion_categories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" varchar(200) NOT NULL,
	"color" varchar(7),
	"is_active" boolean NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "public_discussion_categories_name_check" CHECK (length(btrim("public_discussion_categories"."name")) between 1 and 200 and "public_discussion_categories"."name" = btrim("public_discussion_categories"."name")),
	CONSTRAINT "public_discussion_categories_color_check" CHECK ("public_discussion_categories"."color" is null or "public_discussion_categories"."color" ~ '^#[0-9a-f]{6}$'),
	CONSTRAINT "public_discussion_categories_revision_check" CHECK ("public_discussion_categories"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "public_discussion_comment_reactions" (
	"comment_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"reaction" "public_discussion_reaction" NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "public_discussion_comment_reactions_primary" PRIMARY KEY("comment_id","actor_id")
);
--> statement-breakpoint
CREATE TABLE "public_discussion_comments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"act_id" uuid,
	"section_id" uuid,
	"parent_id" uuid,
	"actor_id" uuid NOT NULL,
	"actor_display_name" varchar(300) NOT NULL,
	"message" text NOT NULL,
	"moderation" "public_discussion_comment_moderation" NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "public_discussion_comments_target_check" CHECK ((
        ("public_discussion_comments"."act_id" is not null and "public_discussion_comments"."section_id" is null)
        or
        ("public_discussion_comments"."act_id" is null and "public_discussion_comments"."section_id" is not null)
      )),
	CONSTRAINT "public_discussion_comments_actor_name_check" CHECK (length(btrim("public_discussion_comments"."actor_display_name")) between 1 and 300 and "public_discussion_comments"."actor_display_name" = btrim("public_discussion_comments"."actor_display_name")),
	CONSTRAINT "public_discussion_comments_message_check" CHECK (length(btrim("public_discussion_comments"."message")) between 1 and 5000 and "public_discussion_comments"."message" = btrim("public_discussion_comments"."message"))
);
--> statement-breakpoint
CREATE TABLE "public_discussion_consultation_acts" (
	"consultation_id" uuid NOT NULL,
	"act_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "public_discussion_consultation_acts_primary" PRIMARY KEY("consultation_id","act_id"),
	CONSTRAINT "public_discussion_consultation_acts_position_check" CHECK ("public_discussion_consultation_acts"."position" between 0 and 1000000)
);
--> statement-breakpoint
CREATE TABLE "public_discussion_consultations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"legacy_id" varchar(200),
	"title" varchar(200) NOT NULL,
	"description_json" jsonb NOT NULL,
	"description_html" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"visibility" "public_discussion_visibility" NOT NULL,
	"initiator_kind" "public_discussion_reference_kind",
	"initiator_community_unit_id" uuid,
	"initiator_enterprise_id" uuid,
	"address_json" jsonb NOT NULL,
	"address_note" varchar(200),
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "public_discussion_consultations_title_check" CHECK (length(btrim("public_discussion_consultations"."title")) between 1 and 200 and "public_discussion_consultations"."title" = btrim("public_discussion_consultations"."title")),
	CONSTRAINT "public_discussion_consultations_description_check" CHECK (jsonb_typeof("public_discussion_consultations"."description_json") = 'object' and octet_length("public_discussion_consultations"."description_html") <= 1000000),
	CONSTRAINT "public_discussion_consultations_initiator_check" CHECK ((
        ("public_discussion_consultations"."initiator_kind" is null
          and "public_discussion_consultations"."initiator_community_unit_id" is null
          and "public_discussion_consultations"."initiator_enterprise_id" is null)
        or
        ("public_discussion_consultations"."initiator_kind" = 'community-structure-unit'
          and "public_discussion_consultations"."initiator_community_unit_id" is not null
          and "public_discussion_consultations"."initiator_enterprise_id" is null)
        or
        ("public_discussion_consultations"."initiator_kind" = 'enterprise'
          and "public_discussion_consultations"."initiator_community_unit_id" is null
          and "public_discussion_consultations"."initiator_enterprise_id" is not null)
      )),
	CONSTRAINT "public_discussion_consultations_address_check" CHECK (jsonb_typeof("public_discussion_consultations"."address_json") = 'object'),
	CONSTRAINT "public_discussion_consultations_revision_check" CHECK ("public_discussion_consultations"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "public_discussion_section_reactions" (
	"section_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"reaction" "public_discussion_reaction" NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "public_discussion_section_reactions_primary" PRIMARY KEY("section_id","actor_id")
);
--> statement-breakpoint
CREATE TABLE "public_discussion_sections" (
	"id" uuid PRIMARY KEY NOT NULL,
	"act_id" uuid NOT NULL,
	"anchor_key" varchar(100) NOT NULL,
	"title" varchar(300),
	"content_json" jsonb NOT NULL,
	"content_html" text NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "public_discussion_sections_anchor_check" CHECK ("public_discussion_sections"."anchor_key" = lower(btrim("public_discussion_sections"."anchor_key")) and "public_discussion_sections"."anchor_key" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "public_discussion_sections_title_check" CHECK ("public_discussion_sections"."title" is null or (length(btrim("public_discussion_sections"."title")) between 1 and 300 and "public_discussion_sections"."title" = btrim("public_discussion_sections"."title"))),
	CONSTRAINT "public_discussion_sections_content_check" CHECK (jsonb_typeof("public_discussion_sections"."content_json") = 'object' and octet_length("public_discussion_sections"."content_html") <= 1000000),
	CONSTRAINT "public_discussion_sections_position_check" CHECK ("public_discussion_sections"."position" between 0 and 1000000)
);
--> statement-breakpoint
CREATE TABLE "public_discussion_tags" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" varchar(200) NOT NULL,
	"color" varchar(7),
	"is_active" boolean NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "public_discussion_tags_name_check" CHECK (length(btrim("public_discussion_tags"."name")) between 1 and 200 and "public_discussion_tags"."name" = btrim("public_discussion_tags"."name")),
	CONSTRAINT "public_discussion_tags_color_check" CHECK ("public_discussion_tags"."color" is null or "public_discussion_tags"."color" ~ '^#[0-9a-f]{6}$'),
	CONSTRAINT "public_discussion_tags_revision_check" CHECK ("public_discussion_tags"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "public_discussion_types" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" varchar(200) NOT NULL,
	"color" varchar(7),
	"is_active" boolean NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "public_discussion_types_name_check" CHECK (length(btrim("public_discussion_types"."name")) between 1 and 200 and "public_discussion_types"."name" = btrim("public_discussion_types"."name")),
	CONSTRAINT "public_discussion_types_color_check" CHECK ("public_discussion_types"."color" is null or "public_discussion_types"."color" ~ '^#[0-9a-f]{6}$'),
	CONSTRAINT "public_discussion_types_revision_check" CHECK ("public_discussion_types"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "public_discussions_settings" (
	"key" varchar(32) PRIMARY KEY NOT NULL,
	"about_json" jsonb NOT NULL,
	"about_html" text NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "public_discussions_settings_singleton_check" CHECK ("public_discussions_settings"."key" = 'default'),
	CONSTRAINT "public_discussions_settings_about_check" CHECK (jsonb_typeof("public_discussions_settings"."about_json") = 'object'),
	CONSTRAINT "public_discussions_settings_html_size_check" CHECK (octet_length("public_discussions_settings"."about_html") <= 1000000),
	CONSTRAINT "public_discussions_settings_revision_check" CHECK ("public_discussions_settings"."revision" >= 0)
);
--> statement-breakpoint
ALTER TABLE "public_discussion_act_documents" ADD CONSTRAINT "public_discussion_act_documents_act_id_public_discussion_acts_id_fk" FOREIGN KEY ("act_id") REFERENCES "public"."public_discussion_acts"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_act_documents" ADD CONSTRAINT "public_discussion_act_documents_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_act_reactions" ADD CONSTRAINT "public_discussion_act_reactions_act_id_public_discussion_acts_id_fk" FOREIGN KEY ("act_id") REFERENCES "public"."public_discussion_acts"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_act_tags" ADD CONSTRAINT "public_discussion_act_tags_act_id_public_discussion_acts_id_fk" FOREIGN KEY ("act_id") REFERENCES "public"."public_discussion_acts"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_act_tags" ADD CONSTRAINT "public_discussion_act_tags_tag_id_public_discussion_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."public_discussion_tags"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_acts" ADD CONSTRAINT "public_discussion_acts_category_id_public_discussion_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."public_discussion_categories"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_acts" ADD CONSTRAINT "public_discussion_acts_type_id_public_discussion_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."public_discussion_types"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_acts" ADD CONSTRAINT "public_discussion_acts_author_community_unit_id_community_structure_units_id_fk" FOREIGN KEY ("author_community_unit_id") REFERENCES "public"."community_structure_units"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_acts" ADD CONSTRAINT "public_discussion_acts_author_enterprise_id_enterprises_id_fk" FOREIGN KEY ("author_enterprise_id") REFERENCES "public"."enterprises"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_acts" ADD CONSTRAINT "public_discussion_acts_initiator_community_unit_id_community_structure_units_id_fk" FOREIGN KEY ("initiator_community_unit_id") REFERENCES "public"."community_structure_units"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_acts" ADD CONSTRAINT "public_discussion_acts_initiator_enterprise_id_enterprises_id_fk" FOREIGN KEY ("initiator_enterprise_id") REFERENCES "public"."enterprises"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_comment_reactions" ADD CONSTRAINT "public_discussion_comment_reactions_comment_id_public_discussion_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."public_discussion_comments"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_comments" ADD CONSTRAINT "public_discussion_comments_act_id_public_discussion_acts_id_fk" FOREIGN KEY ("act_id") REFERENCES "public"."public_discussion_acts"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_comments" ADD CONSTRAINT "public_discussion_comments_section_id_public_discussion_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."public_discussion_sections"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_comments" ADD CONSTRAINT "public_discussion_comments_parent_id_public_discussion_comments_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."public_discussion_comments"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_consultation_acts" ADD CONSTRAINT "public_discussion_consultation_acts_consultation_id_public_discussion_consultations_id_fk" FOREIGN KEY ("consultation_id") REFERENCES "public"."public_discussion_consultations"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_consultation_acts" ADD CONSTRAINT "public_discussion_consultation_acts_act_id_public_discussion_acts_id_fk" FOREIGN KEY ("act_id") REFERENCES "public"."public_discussion_acts"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_consultations" ADD CONSTRAINT "public_discussion_consultations_initiator_community_unit_id_community_structure_units_id_fk" FOREIGN KEY ("initiator_community_unit_id") REFERENCES "public"."community_structure_units"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_consultations" ADD CONSTRAINT "public_discussion_consultations_initiator_enterprise_id_enterprises_id_fk" FOREIGN KEY ("initiator_enterprise_id") REFERENCES "public"."enterprises"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_section_reactions" ADD CONSTRAINT "public_discussion_section_reactions_section_id_public_discussion_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."public_discussion_sections"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_sections" ADD CONSTRAINT "public_discussion_sections_act_id_public_discussion_acts_id_fk" FOREIGN KEY ("act_id") REFERENCES "public"."public_discussion_acts"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "public_discussion_act_documents_position_unique" ON "public_discussion_act_documents" USING btree ("act_id","position");--> statement-breakpoint
CREATE INDEX "public_discussion_act_documents_document_index" ON "public_discussion_act_documents" USING btree ("document_id","act_id");--> statement-breakpoint
CREATE INDEX "public_discussion_act_reactions_actor_index" ON "public_discussion_act_reactions" USING btree ("actor_id","act_id");--> statement-breakpoint
CREATE INDEX "public_discussion_act_tags_tag_index" ON "public_discussion_act_tags" USING btree ("tag_id","act_id");--> statement-breakpoint
CREATE UNIQUE INDEX "public_discussion_acts_legacy_id_unique" ON "public_discussion_acts" USING btree ("legacy_id") WHERE "public_discussion_acts"."legacy_id" is not null;--> statement-breakpoint
CREATE INDEX "public_discussion_acts_public_index" ON "public_discussion_acts" USING btree ("visibility","lifecycle","opens_at","closes_at","id");--> statement-breakpoint
CREATE INDEX "public_discussion_acts_admin_index" ON "public_discussion_acts" USING btree ("lifecycle","updated_at","id");--> statement-breakpoint
CREATE INDEX "public_discussion_acts_category_index" ON "public_discussion_acts" USING btree ("category_id","opens_at","id");--> statement-breakpoint
CREATE INDEX "public_discussion_acts_type_index" ON "public_discussion_acts" USING btree ("type_id","opens_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "public_discussion_categories_name_unique" ON "public_discussion_categories" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "public_discussion_categories_active_name_index" ON "public_discussion_categories" USING btree ("is_active","name","revision");--> statement-breakpoint
CREATE INDEX "public_discussion_comment_reactions_actor_index" ON "public_discussion_comment_reactions" USING btree ("actor_id","comment_id");--> statement-breakpoint
CREATE INDEX "public_discussion_comments_act_index" ON "public_discussion_comments" USING btree ("act_id","parent_id","created_at","id");--> statement-breakpoint
CREATE INDEX "public_discussion_comments_section_index" ON "public_discussion_comments" USING btree ("section_id","parent_id","created_at","id");--> statement-breakpoint
CREATE INDEX "public_discussion_comments_actor_index" ON "public_discussion_comments" USING btree ("actor_id","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "public_discussion_consultation_acts_position_unique" ON "public_discussion_consultation_acts" USING btree ("consultation_id","position");--> statement-breakpoint
CREATE INDEX "public_discussion_consultation_acts_act_index" ON "public_discussion_consultation_acts" USING btree ("act_id","consultation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "public_discussion_consultations_legacy_unique" ON "public_discussion_consultations" USING btree ("legacy_id") WHERE "public_discussion_consultations"."legacy_id" is not null;--> statement-breakpoint
CREATE INDEX "public_discussion_consultations_public_index" ON "public_discussion_consultations" USING btree ("visibility","archived_at","starts_at","id");--> statement-breakpoint
CREATE INDEX "public_discussion_consultations_admin_index" ON "public_discussion_consultations" USING btree ("updated_at","id");--> statement-breakpoint
CREATE INDEX "public_discussion_section_reactions_actor_index" ON "public_discussion_section_reactions" USING btree ("actor_id","section_id");--> statement-breakpoint
CREATE UNIQUE INDEX "public_discussion_sections_anchor_unique" ON "public_discussion_sections" USING btree ("act_id","anchor_key");--> statement-breakpoint
CREATE UNIQUE INDEX "public_discussion_sections_position_unique" ON "public_discussion_sections" USING btree ("act_id","position");--> statement-breakpoint
CREATE INDEX "public_discussion_sections_act_index" ON "public_discussion_sections" USING btree ("act_id","position","id");--> statement-breakpoint
CREATE UNIQUE INDEX "public_discussion_tags_name_unique" ON "public_discussion_tags" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "public_discussion_tags_active_name_index" ON "public_discussion_tags" USING btree ("is_active","name","revision");--> statement-breakpoint
CREATE UNIQUE INDEX "public_discussion_types_name_unique" ON "public_discussion_types" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "public_discussion_types_active_name_index" ON "public_discussion_types" USING btree ("is_active","name","revision");
