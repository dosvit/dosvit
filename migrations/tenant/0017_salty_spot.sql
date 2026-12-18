CREATE TYPE "public"."citizen_service_document_purpose" AS ENUM('related', 'rate-regulation');--> statement-breakpoint
CREATE TYPE "public"."citizen_service_kind" AS ENUM('internal', 'external');--> statement-breakpoint
CREATE TYPE "public"."citizen_service_state" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TYPE "public"."service_catalog_section_state" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TABLE "citizen_service_document_links" (
	"service_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"purpose" "citizen_service_document_purpose" NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "citizen_service_document_links_primary" PRIMARY KEY("service_id","document_id","purpose"),
	CONSTRAINT "citizen_service_document_links_sort_check" CHECK ("citizen_service_document_links"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "citizen_service_online_links" (
	"id" uuid PRIMARY KEY NOT NULL,
	"service_id" uuid NOT NULL,
	"title" varchar(300) NOT NULL,
	"url" varchar(2048) NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "citizen_service_online_links_title_check" CHECK (length(btrim("citizen_service_online_links"."title")) > 0 and "citizen_service_online_links"."title" = btrim("citizen_service_online_links"."title")),
	CONSTRAINT "citizen_service_online_links_url_check" CHECK ("citizen_service_online_links"."url" ~* '^https?://[^/\\]+'),
	CONSTRAINT "citizen_service_online_links_sort_check" CHECK ("citizen_service_online_links"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "citizen_service_provider_links" (
	"service_id" uuid NOT NULL,
	"enterprise_id" uuid NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "citizen_service_provider_links_primary" PRIMARY KEY("service_id","enterprise_id"),
	CONSTRAINT "citizen_service_provider_links_sort_check" CHECK ("citizen_service_provider_links"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "citizen_service_rates" (
	"id" uuid PRIMARY KEY NOT NULL,
	"service_id" uuid NOT NULL,
	"title" varchar(300) NOT NULL,
	"unit" varchar(100) NOT NULL,
	"rate_text" varchar(300) NOT NULL,
	"note" varchar(500),
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "citizen_service_rates_title_check" CHECK (length(btrim("citizen_service_rates"."title")) > 0 and "citizen_service_rates"."title" = btrim("citizen_service_rates"."title")),
	CONSTRAINT "citizen_service_rates_unit_check" CHECK (length(btrim("citizen_service_rates"."unit")) > 0 and "citizen_service_rates"."unit" = btrim("citizen_service_rates"."unit")),
	CONSTRAINT "citizen_service_rates_value_check" CHECK (length(btrim("citizen_service_rates"."rate_text")) > 0 and "citizen_service_rates"."rate_text" = btrim("citizen_service_rates"."rate_text")),
	CONSTRAINT "citizen_service_rates_sort_check" CHECK ("citizen_service_rates"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "citizen_service_regulatory_links" (
	"id" uuid PRIMARY KEY NOT NULL,
	"service_id" uuid NOT NULL,
	"title" varchar(300) NOT NULL,
	"url" varchar(2048) NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "citizen_service_regulatory_links_title_check" CHECK (length(btrim("citizen_service_regulatory_links"."title")) > 0 and "citizen_service_regulatory_links"."title" = btrim("citizen_service_regulatory_links"."title")),
	CONSTRAINT "citizen_service_regulatory_links_url_check" CHECK ("citizen_service_regulatory_links"."url" ~* '^https?://[^/\\]+'),
	CONSTRAINT "citizen_service_regulatory_links_sort_check" CHECK ("citizen_service_regulatory_links"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "citizen_service_templates" (
	"id" uuid PRIMARY KEY NOT NULL,
	"service_id" uuid NOT NULL,
	"object_id" uuid NOT NULL,
	"title" varchar(300),
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "citizen_service_templates_title_check" CHECK ("citizen_service_templates"."title" is null or (
        length(btrim("citizen_service_templates"."title")) > 0 and "citizen_service_templates"."title" = btrim("citizen_service_templates"."title")
      )),
	CONSTRAINT "citizen_service_templates_sort_check" CHECK ("citizen_service_templates"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "citizen_services" (
	"id" uuid PRIMARY KEY NOT NULL,
	"state" "citizen_service_state" NOT NULL,
	"kind" "citizen_service_kind" NOT NULL,
	"section_id" uuid NOT NULL,
	"slug" varchar(300),
	"external_url" varchar(2048),
	"title" varchar(150) NOT NULL,
	"sort_order" integer NOT NULL,
	"body_json" jsonb NOT NULL,
	"body_html" text NOT NULL,
	"instructions_json" jsonb NOT NULL,
	"instructions_html" text NOT NULL,
	"service_term" varchar(300),
	"refusal_json" jsonb NOT NULL,
	"refusal_html" text NOT NULL,
	"result_text" varchar(300),
	"map_url" varchar(2048),
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "citizen_services_slug_check" CHECK ("citizen_services"."slug" is null or (
        "citizen_services"."slug" = lower(btrim("citizen_services"."slug"))
        and "citizen_services"."slug" ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'
      )),
	CONSTRAINT "citizen_services_title_check" CHECK (length(btrim("citizen_services"."title")) > 0 and "citizen_services"."title" = btrim("citizen_services"."title")),
	CONSTRAINT "citizen_services_sort_check" CHECK ("citizen_services"."sort_order" >= 0),
	CONSTRAINT "citizen_services_kind_destination_check" CHECK ((
        ("citizen_services"."kind" = 'internal' and "citizen_services"."slug" is not null)
        or
        ("citizen_services"."kind" = 'external' and "citizen_services"."external_url" is not null)
      )),
	CONSTRAINT "citizen_services_external_url_check" CHECK ("citizen_services"."external_url" is null or "citizen_services"."external_url" ~* '^https?://[^/\\]+'),
	CONSTRAINT "citizen_services_map_url_check" CHECK ("citizen_services"."map_url" is null or "citizen_services"."map_url" ~* '^https?://[^/\\]+'),
	CONSTRAINT "citizen_services_archive_state_check" CHECK ((
        ("citizen_services"."state" = 'archived' and "citizen_services"."archived_at" is not null)
        or
        ("citizen_services"."state" <> 'archived' and "citizen_services"."archived_at" is null)
      )),
	CONSTRAINT "citizen_services_documents_check" CHECK (jsonb_typeof("citizen_services"."body_json") = 'object'
        and jsonb_typeof("citizen_services"."instructions_json") = 'object'
        and jsonb_typeof("citizen_services"."refusal_json") = 'object'),
	CONSTRAINT "citizen_services_html_size_check" CHECK (octet_length("citizen_services"."body_html") <= 1000000
        and octet_length("citizen_services"."instructions_html") <= 1000000
        and octet_length("citizen_services"."refusal_html") <= 1000000)
);
--> statement-breakpoint
CREATE TABLE "service_catalog_sections" (
	"id" uuid PRIMARY KEY NOT NULL,
	"state" "service_catalog_section_state" NOT NULL,
	"slug" varchar(300) NOT NULL,
	"title" varchar(300) NOT NULL,
	"welcome_json" jsonb NOT NULL,
	"welcome_html" text NOT NULL,
	"icon_key" integer,
	"sort_order" integer NOT NULL,
	"parent_id" uuid,
	"responsible_community_unit_id" uuid,
	"responsible_enterprise_id" uuid,
	"news_tag_id" uuid,
	"document_tag_id" uuid,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "service_catalog_sections_slug_check" CHECK ("service_catalog_sections"."slug" = lower(btrim("service_catalog_sections"."slug")) and "service_catalog_sections"."slug" ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'),
	CONSTRAINT "service_catalog_sections_title_check" CHECK (length(btrim("service_catalog_sections"."title")) > 0 and "service_catalog_sections"."title" = btrim("service_catalog_sections"."title")),
	CONSTRAINT "service_catalog_sections_icon_check" CHECK ("service_catalog_sections"."icon_key" is null or "service_catalog_sections"."icon_key" between 1 and 15),
	CONSTRAINT "service_catalog_sections_sort_check" CHECK ("service_catalog_sections"."sort_order" >= 0),
	CONSTRAINT "service_catalog_sections_parent_check" CHECK ("service_catalog_sections"."parent_id" is null or "service_catalog_sections"."parent_id" <> "service_catalog_sections"."id"),
	CONSTRAINT "service_catalog_sections_responsible_check" CHECK (not (
        "service_catalog_sections"."responsible_community_unit_id" is not null
        and "service_catalog_sections"."responsible_enterprise_id" is not null
      )),
	CONSTRAINT "service_catalog_sections_published_root_icon_check" CHECK ("service_catalog_sections"."state" <> 'published' or "service_catalog_sections"."parent_id" is not null or "service_catalog_sections"."icon_key" is not null),
	CONSTRAINT "service_catalog_sections_archive_state_check" CHECK ((
        ("service_catalog_sections"."state" = 'archived' and "service_catalog_sections"."archived_at" is not null)
        or
        ("service_catalog_sections"."state" <> 'archived' and "service_catalog_sections"."archived_at" is null)
      )),
	CONSTRAINT "service_catalog_sections_welcome_check" CHECK (jsonb_typeof("service_catalog_sections"."welcome_json") = 'object'),
	CONSTRAINT "service_catalog_sections_html_size_check" CHECK (octet_length("service_catalog_sections"."welcome_html") <= 1000000)
);
--> statement-breakpoint
CREATE TABLE "service_catalog_settings" (
	"key" varchar(32) PRIMARY KEY NOT NULL,
	"about_json" jsonb NOT NULL,
	"about_html" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "service_catalog_settings_singleton_check" CHECK ("service_catalog_settings"."key" = 'default'),
	CONSTRAINT "service_catalog_settings_about_check" CHECK (jsonb_typeof("service_catalog_settings"."about_json") = 'object'),
	CONSTRAINT "service_catalog_settings_html_size_check" CHECK (octet_length("service_catalog_settings"."about_html") <= 1000000)
);
--> statement-breakpoint
ALTER TABLE "citizen_service_document_links" ADD CONSTRAINT "citizen_service_document_links_service_id_citizen_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."citizen_services"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "citizen_service_document_links" ADD CONSTRAINT "citizen_service_document_links_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "citizen_service_online_links" ADD CONSTRAINT "citizen_service_online_links_service_id_citizen_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."citizen_services"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "citizen_service_provider_links" ADD CONSTRAINT "citizen_service_provider_links_service_id_citizen_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."citizen_services"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "citizen_service_provider_links" ADD CONSTRAINT "citizen_service_provider_links_enterprise_id_enterprises_id_fk" FOREIGN KEY ("enterprise_id") REFERENCES "public"."enterprises"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "citizen_service_rates" ADD CONSTRAINT "citizen_service_rates_service_id_citizen_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."citizen_services"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "citizen_service_regulatory_links" ADD CONSTRAINT "citizen_service_regulatory_links_service_id_citizen_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."citizen_services"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "citizen_service_templates" ADD CONSTRAINT "citizen_service_templates_service_id_citizen_services_id_fk" FOREIGN KEY ("service_id") REFERENCES "public"."citizen_services"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "citizen_service_templates" ADD CONSTRAINT "citizen_service_templates_object_id_stored_objects_id_fk" FOREIGN KEY ("object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "citizen_services" ADD CONSTRAINT "citizen_services_section_id_service_catalog_sections_id_fk" FOREIGN KEY ("section_id") REFERENCES "public"."service_catalog_sections"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "service_catalog_sections" ADD CONSTRAINT "service_catalog_sections_parent_id_service_catalog_sections_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."service_catalog_sections"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "service_catalog_sections" ADD CONSTRAINT "service_catalog_sections_responsible_community_unit_id_community_structure_units_id_fk" FOREIGN KEY ("responsible_community_unit_id") REFERENCES "public"."community_structure_units"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "service_catalog_sections" ADD CONSTRAINT "service_catalog_sections_responsible_enterprise_id_enterprises_id_fk" FOREIGN KEY ("responsible_enterprise_id") REFERENCES "public"."enterprises"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "service_catalog_sections" ADD CONSTRAINT "service_catalog_sections_news_tag_id_news_tags_id_fk" FOREIGN KEY ("news_tag_id") REFERENCES "public"."news_tags"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "service_catalog_sections" ADD CONSTRAINT "service_catalog_sections_document_tag_id_document_tags_id_fk" FOREIGN KEY ("document_tag_id") REFERENCES "public"."document_tags"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "citizen_service_document_links_order_unique" ON "citizen_service_document_links" USING btree ("service_id","purpose","sort_order");--> statement-breakpoint
CREATE INDEX "citizen_service_document_links_document_index" ON "citizen_service_document_links" USING btree ("document_id","service_id");--> statement-breakpoint
CREATE UNIQUE INDEX "citizen_service_online_links_order_unique" ON "citizen_service_online_links" USING btree ("service_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "citizen_service_provider_links_order_unique" ON "citizen_service_provider_links" USING btree ("service_id","sort_order");--> statement-breakpoint
CREATE INDEX "citizen_service_provider_links_enterprise_index" ON "citizen_service_provider_links" USING btree ("enterprise_id","service_id");--> statement-breakpoint
CREATE UNIQUE INDEX "citizen_service_rates_order_unique" ON "citizen_service_rates" USING btree ("service_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "citizen_service_regulatory_links_order_unique" ON "citizen_service_regulatory_links" USING btree ("service_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "citizen_service_templates_order_unique" ON "citizen_service_templates" USING btree ("service_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "citizen_service_templates_object_unique" ON "citizen_service_templates" USING btree ("service_id","object_id");--> statement-breakpoint
CREATE UNIQUE INDEX "citizen_services_slug_unique" ON "citizen_services" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "citizen_services_public_section_index" ON "citizen_services" USING btree ("section_id","state","sort_order","title","id");--> statement-breakpoint
CREATE INDEX "citizen_services_admin_index" ON "citizen_services" USING btree ("state","updated_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "service_catalog_sections_slug_unique" ON "service_catalog_sections" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "service_catalog_sections_public_index" ON "service_catalog_sections" USING btree ("state","parent_id","sort_order","title","id");--> statement-breakpoint
CREATE INDEX "service_catalog_sections_admin_index" ON "service_catalog_sections" USING btree ("state","updated_at","id");