-- Investment Projects target schema, generated from the feature-owned Drizzle model.
CREATE TYPE "public"."investment_project_lifecycle" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TABLE "investment_project_addresses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"postcode" varchar(40),
	"country" varchar(200),
	"country_code" varchar(2),
	"city" varchar(300),
	"territorial_unit_id" uuid,
	"region" varchar(300),
	"district" varchar(300),
	"street" varchar(300),
	"building" varchar(80),
	"apartment" varchar(80),
	"latitude" double precision,
	"longitude" double precision,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "investment_project_addresses_position_check" CHECK ("investment_project_addresses"."position" between 0 and 1000000),
	CONSTRAINT "investment_project_addresses_country_code_check" CHECK ("investment_project_addresses"."country_code" is null or "investment_project_addresses"."country_code" ~ '^[A-Z]{2}$'),
	CONSTRAINT "investment_project_addresses_coordinate_pair_check" CHECK (("investment_project_addresses"."latitude" is null) = ("investment_project_addresses"."longitude" is null)),
	CONSTRAINT "investment_project_addresses_latitude_check" CHECK ("investment_project_addresses"."latitude" is null or "investment_project_addresses"."latitude" between -90 and 90),
	CONSTRAINT "investment_project_addresses_longitude_check" CHECK ("investment_project_addresses"."longitude" is null or "investment_project_addresses"."longitude" between -180 and 180),
	CONSTRAINT "investment_project_addresses_revision_check" CHECK ("investment_project_addresses"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "investment_project_categories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" varchar(160) NOT NULL,
	"name" varchar(200) NOT NULL,
	"color" varchar(7),
	"is_active" boolean NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "investment_project_categories_slug_check" CHECK ("investment_project_categories"."slug" = lower(btrim("investment_project_categories"."slug")) and "investment_project_categories"."slug" ~ '^[a-z0-9_-]+$'),
	CONSTRAINT "investment_project_categories_name_check" CHECK (length(btrim("investment_project_categories"."name")) between 1 and 200 and "investment_project_categories"."name" = btrim("investment_project_categories"."name")),
	CONSTRAINT "investment_project_categories_color_check" CHECK ("investment_project_categories"."color" is null or "investment_project_categories"."color" ~ '^#[0-9a-f]{6}$'),
	CONSTRAINT "investment_project_categories_revision_check" CHECK ("investment_project_categories"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "investment_project_documents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"object_id" uuid NOT NULL,
	"title" varchar(300) NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "investment_project_documents_title_check" CHECK (length(btrim("investment_project_documents"."title")) between 1 and 300 and "investment_project_documents"."title" = btrim("investment_project_documents"."title")),
	CONSTRAINT "investment_project_documents_position_check" CHECK ("investment_project_documents"."position" between 0 and 1000000)
);
--> statement-breakpoint
CREATE TABLE "investment_project_funding_sources" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" varchar(200) NOT NULL,
	"is_active" boolean NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "investment_project_funding_sources_name_check" CHECK (length(btrim("investment_project_funding_sources"."name")) between 1 and 200 and "investment_project_funding_sources"."name" = btrim("investment_project_funding_sources"."name")),
	CONSTRAINT "investment_project_funding_sources_revision_check" CHECK ("investment_project_funding_sources"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "investment_project_gallery_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"project_id" uuid NOT NULL,
	"object_id" uuid NOT NULL,
	"caption" varchar(500),
	"position" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "investment_project_gallery_items_position_check" CHECK ("investment_project_gallery_items"."position" between 0 and 1000000)
);
--> statement-breakpoint
CREATE TABLE "investment_project_project_tags" (
	"project_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "investment_project_project_tags_primary" PRIMARY KEY("project_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "investment_project_tags" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" varchar(200) NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "investment_project_tags_name_check" CHECK (length(btrim("investment_project_tags"."name")) between 1 and 200 and "investment_project_tags"."name" = btrim("investment_project_tags"."name")),
	CONSTRAINT "investment_project_tags_revision_check" CHECK ("investment_project_tags"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "investment_projects" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" varchar(160) NOT NULL,
	"project_number" varchar(20),
	"title" varchar(100) NOT NULL,
	"introduction" varchar(100),
	"description_json" jsonb NOT NULL,
	"description_html" text NOT NULL,
	"key_steps_json" jsonb,
	"key_steps_html" text,
	"category_id" uuid NOT NULL,
	"funding_source_id" uuid,
	"budget_amount" bigint NOT NULL,
	"profitability_percent" integer NOT NULL,
	"payback_months" integer NOT NULL,
	"author" varchar(300),
	"creation_on" date,
	"implementation_on" date,
	"completion_on" date,
	"lifecycle" "investment_project_lifecycle" NOT NULL,
	"cover_object_id" uuid,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "investment_projects_slug_check" CHECK ("investment_projects"."slug" = lower(btrim("investment_projects"."slug")) and "investment_projects"."slug" ~ '^[a-z0-9_-]+$'),
	CONSTRAINT "investment_projects_title_check" CHECK (length(btrim("investment_projects"."title")) between 1 and 100 and "investment_projects"."title" = btrim("investment_projects"."title")),
	CONSTRAINT "investment_projects_project_number_check" CHECK ("investment_projects"."project_number" is null or (length(btrim("investment_projects"."project_number")) between 1 and 20 and "investment_projects"."project_number" = btrim("investment_projects"."project_number"))),
	CONSTRAINT "investment_projects_introduction_check" CHECK ("investment_projects"."introduction" is null or (length(btrim("investment_projects"."introduction")) between 1 and 100 and "investment_projects"."introduction" = btrim("investment_projects"."introduction"))),
	CONSTRAINT "investment_projects_description_object_check" CHECK (jsonb_typeof("investment_projects"."description_json") = 'object'),
	CONSTRAINT "investment_projects_key_steps_object_check" CHECK ("investment_projects"."key_steps_json" is null or jsonb_typeof("investment_projects"."key_steps_json") = 'object'),
	CONSTRAINT "investment_projects_key_steps_projection_check" CHECK (("investment_projects"."key_steps_json" is null) = ("investment_projects"."key_steps_html" is null)),
	CONSTRAINT "investment_projects_budget_check" CHECK ("investment_projects"."budget_amount" >= 0),
	CONSTRAINT "investment_projects_profitability_check" CHECK ("investment_projects"."profitability_percent" >= 0),
	CONSTRAINT "investment_projects_payback_check" CHECK ("investment_projects"."payback_months" >= 0),
	CONSTRAINT "investment_projects_date_order_check" CHECK (("investment_projects"."creation_on" is null or "investment_projects"."implementation_on" is null or "investment_projects"."creation_on" <= "investment_projects"."implementation_on")
        and ("investment_projects"."implementation_on" is null or "investment_projects"."completion_on" is null or "investment_projects"."implementation_on" <= "investment_projects"."completion_on")
        and ("investment_projects"."implementation_on" is not null or "investment_projects"."creation_on" is null or "investment_projects"."completion_on" is null or "investment_projects"."creation_on" <= "investment_projects"."completion_on")),
	CONSTRAINT "investment_projects_revision_check" CHECK ("investment_projects"."revision" >= 0)
);
--> statement-breakpoint
ALTER TABLE "investment_project_addresses" ADD CONSTRAINT "investment_project_addresses_project_id_investment_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."investment_projects"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "investment_project_documents" ADD CONSTRAINT "investment_project_documents_project_id_investment_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."investment_projects"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "investment_project_documents" ADD CONSTRAINT "investment_project_documents_object_id_stored_objects_id_fk" FOREIGN KEY ("object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "investment_project_gallery_items" ADD CONSTRAINT "investment_project_gallery_items_project_id_investment_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."investment_projects"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "investment_project_gallery_items" ADD CONSTRAINT "investment_project_gallery_items_object_id_stored_objects_id_fk" FOREIGN KEY ("object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "investment_project_project_tags" ADD CONSTRAINT "investment_project_project_tags_project_id_investment_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."investment_projects"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "investment_project_project_tags" ADD CONSTRAINT "investment_project_project_tags_tag_id_investment_project_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."investment_project_tags"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "investment_projects" ADD CONSTRAINT "investment_projects_category_id_investment_project_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."investment_project_categories"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "investment_projects" ADD CONSTRAINT "investment_projects_funding_source_id_investment_project_funding_sources_id_fk" FOREIGN KEY ("funding_source_id") REFERENCES "public"."investment_project_funding_sources"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "investment_projects" ADD CONSTRAINT "investment_projects_cover_object_id_stored_objects_id_fk" FOREIGN KEY ("cover_object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "investment_project_addresses_position_unique" ON "investment_project_addresses" USING btree ("project_id","position");--> statement-breakpoint
CREATE INDEX "investment_project_addresses_project_order_index" ON "investment_project_addresses" USING btree ("project_id","position","id");--> statement-breakpoint
CREATE INDEX "investment_project_addresses_territorial_unit_index" ON "investment_project_addresses" USING btree ("territorial_unit_id","project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "investment_project_categories_slug_unique" ON "investment_project_categories" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "investment_project_categories_public_index" ON "investment_project_categories" USING btree ("is_active","name","id");--> statement-breakpoint
CREATE UNIQUE INDEX "investment_project_documents_position_unique" ON "investment_project_documents" USING btree ("project_id","position");--> statement-breakpoint
CREATE INDEX "investment_project_documents_project_order_index" ON "investment_project_documents" USING btree ("project_id","position","id");--> statement-breakpoint
CREATE INDEX "investment_project_documents_object_index" ON "investment_project_documents" USING btree ("object_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "investment_project_funding_sources_name_unique" ON "investment_project_funding_sources" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "investment_project_funding_sources_public_index" ON "investment_project_funding_sources" USING btree ("is_active","name","id");--> statement-breakpoint
CREATE UNIQUE INDEX "investment_project_gallery_items_position_unique" ON "investment_project_gallery_items" USING btree ("project_id","position");--> statement-breakpoint
CREATE INDEX "investment_project_gallery_items_project_order_index" ON "investment_project_gallery_items" USING btree ("project_id","position","id");--> statement-breakpoint
CREATE INDEX "investment_project_gallery_items_object_index" ON "investment_project_gallery_items" USING btree ("object_id","id");--> statement-breakpoint
CREATE INDEX "investment_project_project_tags_tag_index" ON "investment_project_project_tags" USING btree ("tag_id","project_id");--> statement-breakpoint
CREATE UNIQUE INDEX "investment_project_tags_name_unique" ON "investment_project_tags" USING btree (lower("name"));--> statement-breakpoint
CREATE INDEX "investment_project_tags_name_index" ON "investment_project_tags" USING btree ("name","id");--> statement-breakpoint
CREATE UNIQUE INDEX "investment_projects_slug_unique" ON "investment_projects" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "investment_projects_public_order_index" ON "investment_projects" USING btree ("lifecycle","creation_on","created_at","id");--> statement-breakpoint
CREATE INDEX "investment_projects_category_filter_index" ON "investment_projects" USING btree ("category_id","lifecycle","id");--> statement-breakpoint
CREATE INDEX "investment_projects_funding_filter_index" ON "investment_projects" USING btree ("funding_source_id","lifecycle","id");--> statement-breakpoint
CREATE INDEX "investment_projects_implementation_filter_index" ON "investment_projects" USING btree ("implementation_on","id");--> statement-breakpoint
CREATE INDEX "investment_projects_completion_filter_index" ON "investment_projects" USING btree ("completion_on","id");--> statement-breakpoint
CREATE INDEX "investment_projects_title_search_index" ON "investment_projects" USING btree ("title","id");--> statement-breakpoint
CREATE INDEX "investment_projects_number_search_index" ON "investment_projects" USING btree ("project_number","id");
