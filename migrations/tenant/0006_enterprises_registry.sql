CREATE TYPE "public"."enterprise_lifecycle_status" AS ENUM('active', 'inactive', 'archived');--> statement-breakpoint
CREATE TYPE "public"."enterprise_offering_kind" AS ENUM('product', 'service');--> statement-breakpoint
CREATE TYPE "public"."enterprise_offering_state" AS ENUM('active', 'inactive');--> statement-breakpoint
CREATE TYPE "public"."enterprise_property_classification" AS ENUM('communal', 'municipal', 'private', 'cooperative');--> statement-breakpoint
CREATE TABLE "enterprise_offerings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"enterprise_id" uuid NOT NULL,
	"kind" "enterprise_offering_kind" NOT NULL,
	"status" "enterprise_offering_state" NOT NULL,
	"title" varchar(300) NOT NULL,
	"description" text,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "enterprise_offerings_nonblank_title_check" CHECK (length(btrim("enterprise_offerings"."title")) > 0),
	CONSTRAINT "enterprise_offerings_nonnegative_sort_check" CHECK ("enterprise_offerings"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "enterprise_ownership_types" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" varchar(200) NOT NULL,
	"is_active" boolean NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "enterprise_ownership_types_nonblank_title_check" CHECK (length(btrim("enterprise_ownership_types"."title")) > 0),
	CONSTRAINT "enterprise_ownership_types_nonnegative_sort_check" CHECK ("enterprise_ownership_types"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "enterprise_schedule_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"enterprise_id" uuid NOT NULL,
	"label" varchar(80) NOT NULL,
	"working_hours" varchar(120) NOT NULL,
	"break_hours" varchar(120),
	"sort_order" integer NOT NULL,
	CONSTRAINT "enterprise_schedule_nonnegative_sort_check" CHECK ("enterprise_schedule_entries"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "enterprise_sectors" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" varchar(200) NOT NULL,
	"color" varchar(7),
	"is_active" boolean NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "enterprise_sectors_nonblank_title_check" CHECK (length(btrim("enterprise_sectors"."title")) > 0),
	CONSTRAINT "enterprise_sectors_color_check" CHECK ("enterprise_sectors"."color" is null or "enterprise_sectors"."color" ~ '^#[0-9A-Fa-f]{6}$'),
	CONSTRAINT "enterprise_sectors_nonnegative_sort_check" CHECK ("enterprise_sectors"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "enterprises" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" varchar(120) NOT NULL,
	"status" "enterprise_lifecycle_status" NOT NULL,
	"sector_id" uuid NOT NULL,
	"ownership_type_id" uuid NOT NULL,
	"property_type" "enterprise_property_classification" NOT NULL,
	"edrpou" varchar(8),
	"employee_count" integer,
	"title" varchar(300) NOT NULL,
	"manager_name" varchar(300),
	"description" text,
	"phones" jsonb NOT NULL,
	"emails" jsonb NOT NULL,
	"website" varchar(2048),
	"territorial_unit_id" uuid NOT NULL,
	"address_locality" varchar(200) NOT NULL,
	"address_street" varchar(300) NOT NULL,
	"address_building" varchar(80) NOT NULL,
	"address_postcode" varchar(20),
	"latitude" double precision NOT NULL,
	"longitude" double precision NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"published_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	CONSTRAINT "enterprises_nonblank_title_check" CHECK (length(btrim("enterprises"."title")) > 0),
	CONSTRAINT "enterprises_edrpou_check" CHECK ("enterprises"."edrpou" is null or "enterprises"."edrpou" ~ '^[0-9]{8}$'),
	CONSTRAINT "enterprises_employee_count_check" CHECK ("enterprises"."employee_count" is null or "enterprises"."employee_count" >= 0),
	CONSTRAINT "enterprises_latitude_check" CHECK ("enterprises"."latitude" between -90 and 90),
	CONSTRAINT "enterprises_longitude_check" CHECK ("enterprises"."longitude" between -180 and 180),
	CONSTRAINT "enterprises_publication_state_check" CHECK ((
        ("enterprises"."status" = 'active' and "enterprises"."published_at" is not null and "enterprises"."archived_at" is null)
        or
        ("enterprises"."status" = 'inactive' and "enterprises"."published_at" is null and "enterprises"."archived_at" is null)
        or
        ("enterprises"."status" = 'archived' and "enterprises"."published_at" is null and "enterprises"."archived_at" is not null)
      ))
);
--> statement-breakpoint
ALTER TABLE "enterprise_offerings" ADD CONSTRAINT "enterprise_offerings_enterprise_id_enterprises_id_fk" FOREIGN KEY ("enterprise_id") REFERENCES "public"."enterprises"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "enterprise_schedule_entries" ADD CONSTRAINT "enterprise_schedule_entries_enterprise_id_enterprises_id_fk" FOREIGN KEY ("enterprise_id") REFERENCES "public"."enterprises"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "enterprises" ADD CONSTRAINT "enterprises_sector_id_enterprise_sectors_id_fk" FOREIGN KEY ("sector_id") REFERENCES "public"."enterprise_sectors"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "enterprises" ADD CONSTRAINT "enterprises_ownership_type_id_enterprise_ownership_types_id_fk" FOREIGN KEY ("ownership_type_id") REFERENCES "public"."enterprise_ownership_types"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "enterprise_offerings_public_order_index" ON "enterprise_offerings" USING btree ("enterprise_id","status","sort_order","id");--> statement-breakpoint
CREATE UNIQUE INDEX "enterprise_ownership_types_title_unique" ON "enterprise_ownership_types" USING btree (lower("title"));--> statement-breakpoint
CREATE INDEX "enterprise_ownership_types_order_index" ON "enterprise_ownership_types" USING btree ("is_active","sort_order","id");--> statement-breakpoint
CREATE INDEX "enterprise_schedule_order_index" ON "enterprise_schedule_entries" USING btree ("enterprise_id","sort_order","id");--> statement-breakpoint
CREATE UNIQUE INDEX "enterprise_sectors_title_unique" ON "enterprise_sectors" USING btree (lower("title"));--> statement-breakpoint
CREATE INDEX "enterprise_sectors_order_index" ON "enterprise_sectors" USING btree ("is_active","sort_order","id");--> statement-breakpoint
CREATE UNIQUE INDEX "enterprises_slug_unique" ON "enterprises" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "enterprises_public_order_index" ON "enterprises" USING btree ("status","title","id");--> statement-breakpoint
CREATE INDEX "enterprises_sector_filter_index" ON "enterprises" USING btree ("status","sector_id","id");--> statement-breakpoint
CREATE INDEX "enterprises_ownership_filter_index" ON "enterprises" USING btree ("status","ownership_type_id","id");--> statement-breakpoint
CREATE INDEX "enterprises_territorial_filter_index" ON "enterprises" USING btree ("status","territorial_unit_id","id");--> statement-breakpoint
CREATE INDEX "enterprises_edrpou_search_index" ON "enterprises" USING btree ("edrpou");