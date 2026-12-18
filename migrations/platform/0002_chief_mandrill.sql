CREATE TABLE "legacy_identity_mappings" (
	"mapping_key" text PRIMARY KEY NOT NULL,
	"scope_id" text NOT NULL,
	"target_id" uuid NOT NULL,
	"entity_type" varchar(80) NOT NULL,
	"legacy_id" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "legacy_migration_checkpoints" (
	"scope_id" text PRIMARY KEY NOT NULL,
	"manifest_checksum" varchar(64) NOT NULL,
	"revision" integer NOT NULL,
	"status" varchar(20) NOT NULL,
	"cursor" text,
	"extracted_record_count" integer NOT NULL,
	"loaded_record_count" integer NOT NULL,
	"source_checksum" varchar(64) NOT NULL,
	"target_checksum" varchar(64) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "municipality_branding" (
	"municipality_id" uuid PRIMARY KEY NOT NULL,
	"meta_title" text,
	"meta_description" text,
	"legacy_logo_source_path" text,
	"legacy_share_image_source_path" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "municipality_geography" (
	"municipality_id" uuid PRIMARY KEY NOT NULL,
	"region_id" uuid NOT NULL,
	"administrative_center_id" uuid,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "municipality_legacy_routes" (
	"id" uuid PRIMARY KEY NOT NULL,
	"municipality_id" uuid NOT NULL,
	"feature_key" varchar(80) NOT NULL,
	"from_path" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "regions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "settlement_types" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "territorial_districts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"region_id" uuid NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "territorial_units" (
	"id" uuid PRIMARY KEY NOT NULL,
	"municipality_id" uuid NOT NULL,
	"district_id" uuid NOT NULL,
	"settlement_type_id" uuid NOT NULL,
	"name" text NOT NULL,
	"legacy_slug" text NOT NULL,
	"area_square_kilometers" double precision,
	"population" integer,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "municipality_features" ADD COLUMN "admin_navigation_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "municipality_features" ADD COLUMN "extended_navigation_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "municipality_features" ADD COLUMN "extended_navigation_order" integer;--> statement-breakpoint
ALTER TABLE "municipality_branding" ADD CONSTRAINT "municipality_branding_municipality_id_municipalities_id_fk" FOREIGN KEY ("municipality_id") REFERENCES "public"."municipalities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "municipality_geography" ADD CONSTRAINT "municipality_geography_municipality_id_municipalities_id_fk" FOREIGN KEY ("municipality_id") REFERENCES "public"."municipalities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "municipality_geography" ADD CONSTRAINT "municipality_geography_region_id_regions_id_fk" FOREIGN KEY ("region_id") REFERENCES "public"."regions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "municipality_geography" ADD CONSTRAINT "municipality_geography_administrative_center_id_territorial_units_id_fk" FOREIGN KEY ("administrative_center_id") REFERENCES "public"."territorial_units"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "municipality_legacy_routes" ADD CONSTRAINT "municipality_legacy_routes_municipality_id_municipalities_id_fk" FOREIGN KEY ("municipality_id") REFERENCES "public"."municipalities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "territorial_districts" ADD CONSTRAINT "territorial_districts_region_id_regions_id_fk" FOREIGN KEY ("region_id") REFERENCES "public"."regions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "territorial_units" ADD CONSTRAINT "territorial_units_municipality_id_municipalities_id_fk" FOREIGN KEY ("municipality_id") REFERENCES "public"."municipalities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "territorial_units" ADD CONSTRAINT "territorial_units_district_id_territorial_districts_id_fk" FOREIGN KEY ("district_id") REFERENCES "public"."territorial_districts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "territorial_units" ADD CONSTRAINT "territorial_units_settlement_type_id_settlement_types_id_fk" FOREIGN KEY ("settlement_type_id") REFERENCES "public"."settlement_types"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "legacy_identity_mappings_target_unique" ON "legacy_identity_mappings" USING btree ("scope_id","target_id");--> statement-breakpoint
CREATE INDEX "legacy_identity_mappings_scope_index" ON "legacy_identity_mappings" USING btree ("scope_id");--> statement-breakpoint
CREATE INDEX "legacy_migration_checkpoints_status_index" ON "legacy_migration_checkpoints" USING btree ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "municipality_legacy_routes_path_unique" ON "municipality_legacy_routes" USING btree ("municipality_id","from_path");--> statement-breakpoint
CREATE INDEX "territorial_districts_region_index" ON "territorial_districts" USING btree ("region_id");--> statement-breakpoint
CREATE INDEX "territorial_units_municipality_index" ON "territorial_units" USING btree ("municipality_id");--> statement-breakpoint
CREATE INDEX "territorial_units_district_index" ON "territorial_units" USING btree ("district_id");