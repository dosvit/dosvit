CREATE TYPE "public"."open_budget_classifier_type" AS ENUM('income', 'expenditure');--> statement-breakpoint
CREATE TYPE "public"."open_budget_mode" AS ENUM('local', 'official');--> statement-breakpoint
CREATE TABLE "open_budget_classifiers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"type" "open_budget_classifier_type" NOT NULL,
	"code" varchar(100),
	"name" varchar(500) NOT NULL,
	"alias" varchar(500),
	"is_default" boolean NOT NULL,
	"is_total" boolean NOT NULL,
	"is_profitable" boolean NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "open_budget_classifiers_strings_check" CHECK (length(btrim("open_budget_classifiers"."name")) between 1 and 500
        and "open_budget_classifiers"."name" = btrim("open_budget_classifiers"."name")
        and ("open_budget_classifiers"."code" is null or (
          length(btrim("open_budget_classifiers"."code")) between 1 and 100
          and "open_budget_classifiers"."code" = btrim("open_budget_classifiers"."code")
        ))
        and ("open_budget_classifiers"."alias" is null or (
          length(btrim("open_budget_classifiers"."alias")) between 1 and 500
          and "open_budget_classifiers"."alias" = btrim("open_budget_classifiers"."alias")
        ))),
	CONSTRAINT "open_budget_classifiers_order_check" CHECK ("open_budget_classifiers"."sort_order" >= 0),
	CONSTRAINT "open_budget_classifiers_timestamps_check" CHECK ("open_budget_classifiers"."updated_at" >= "open_budget_classifiers"."created_at")
);
--> statement-breakpoint
CREATE TABLE "open_budget_entries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"classifier_id" uuid NOT NULL,
	"code" varchar(100),
	"name" varchar(500) NOT NULL,
	"group_code" varchar(100),
	"group_name" varchar(500),
	"is_transfer" boolean NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "open_budget_entries_strings_check" CHECK (length(btrim("open_budget_entries"."name")) between 1 and 500
        and "open_budget_entries"."name" = btrim("open_budget_entries"."name")
        and ("open_budget_entries"."code" is null or (
          length(btrim("open_budget_entries"."code")) between 1 and 100
          and "open_budget_entries"."code" = btrim("open_budget_entries"."code")
        ))),
	CONSTRAINT "open_budget_entries_group_check" CHECK ((
        "open_budget_entries"."group_code" is null and "open_budget_entries"."group_name" is null
      ) or (
        "open_budget_entries"."group_code" is not null
        and length(btrim("open_budget_entries"."group_code")) between 1 and 100
        and "open_budget_entries"."group_code" = btrim("open_budget_entries"."group_code")
        and "open_budget_entries"."group_name" is not null
        and length(btrim("open_budget_entries"."group_name")) between 1 and 500
        and "open_budget_entries"."group_name" = btrim("open_budget_entries"."group_name")
      )),
	CONSTRAINT "open_budget_entries_order_check" CHECK ("open_budget_entries"."sort_order" >= 0),
	CONSTRAINT "open_budget_entries_timestamps_check" CHECK ("open_budget_entries"."updated_at" >= "open_budget_entries"."created_at")
);
--> statement-breakpoint
CREATE TABLE "open_budget_official_projections" (
	"budget_id" varchar(200) PRIMARY KEY NOT NULL,
	"title" varchar(1000) NOT NULL,
	"period_label" varchar(200) NOT NULL,
	"currency" varchar(16) NOT NULL,
	"income_plan" numeric NOT NULL,
	"income_fact" numeric NOT NULL,
	"expenditure_plan" numeric NOT NULL,
	"expenditure_fact" numeric NOT NULL,
	"external_url" varchar(4096) NOT NULL,
	"source_updated_at" timestamp with time zone,
	"fetched_at" timestamp with time zone NOT NULL,
	"source_payload_sha256" varchar(64) NOT NULL,
	CONSTRAINT "open_budget_official_projections_strings_check" CHECK (length(btrim("open_budget_official_projections"."budget_id")) between 1 and 200
        and "open_budget_official_projections"."budget_id" = btrim("open_budget_official_projections"."budget_id")
        and length(btrim("open_budget_official_projections"."title")) between 1 and 1000
        and "open_budget_official_projections"."title" = btrim("open_budget_official_projections"."title")
        and length(btrim("open_budget_official_projections"."period_label")) between 1 and 200
        and "open_budget_official_projections"."period_label" = btrim("open_budget_official_projections"."period_label")
        and length(btrim("open_budget_official_projections"."currency")) between 1 and 16
        and "open_budget_official_projections"."currency" = btrim("open_budget_official_projections"."currency")),
	CONSTRAINT "open_budget_official_projections_money_check" CHECK ("open_budget_official_projections"."income_plan" >= 0
        and "open_budget_official_projections"."income_fact" >= 0
        and "open_budget_official_projections"."expenditure_plan" >= 0
        and "open_budget_official_projections"."expenditure_fact" >= 0),
	CONSTRAINT "open_budget_official_projections_url_check" CHECK (length("open_budget_official_projections"."external_url") between 1 and 4096
        and "open_budget_official_projections"."external_url" ~ '^https://'
        and "open_budget_official_projections"."external_url" !~ '^https://[^/@]+@'),
	CONSTRAINT "open_budget_official_projections_sha_check" CHECK ("open_budget_official_projections"."source_payload_sha256" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "open_budget_periods" (
	"id" uuid PRIMARY KEY NOT NULL,
	"year" integer NOT NULL,
	"quarter" integer NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "open_budget_periods_year_check" CHECK ("open_budget_periods"."year" between 1970 and 2200),
	CONSTRAINT "open_budget_periods_quarter_check" CHECK ("open_budget_periods"."quarter" between 1 and 4),
	CONSTRAINT "open_budget_periods_revision_check" CHECK ("open_budget_periods"."revision" >= 0),
	CONSTRAINT "open_budget_periods_timestamps_check" CHECK ("open_budget_periods"."updated_at" >= "open_budget_periods"."created_at")
);
--> statement-breakpoint
CREATE TABLE "open_budget_settings" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"mode" "open_budget_mode" NOT NULL,
	"official_budget_id" varchar(200),
	"title_text" varchar(200),
	"related_documents_tag_id" uuid,
	"responsible_unit_id" uuid,
	"show_participation_budget" boolean NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "open_budget_settings_singleton_check" CHECK ("open_budget_settings"."singleton" = true),
	CONSTRAINT "open_budget_settings_mode_check" CHECK ("open_budget_settings"."mode" <> 'official' or "open_budget_settings"."official_budget_id" is not null),
	CONSTRAINT "open_budget_settings_official_id_check" CHECK ("open_budget_settings"."official_budget_id" is null or (
        length(btrim("open_budget_settings"."official_budget_id")) between 1 and 200
        and "open_budget_settings"."official_budget_id" = btrim("open_budget_settings"."official_budget_id")
      )),
	CONSTRAINT "open_budget_settings_title_check" CHECK ("open_budget_settings"."title_text" is null or (
        length(btrim("open_budget_settings"."title_text")) between 1 and 200
        and "open_budget_settings"."title_text" = btrim("open_budget_settings"."title_text")
      )),
	CONSTRAINT "open_budget_settings_revision_check" CHECK ("open_budget_settings"."revision" >= 0),
	CONSTRAINT "open_budget_settings_timestamps_check" CHECK ("open_budget_settings"."updated_at" >= "open_budget_settings"."created_at")
);
--> statement-breakpoint
CREATE TABLE "open_budget_values" (
	"period_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"plan" numeric NOT NULL,
	"fact" numeric NOT NULL,
	CONSTRAINT "open_budget_values_primary_key" PRIMARY KEY("period_id","entry_id"),
	CONSTRAINT "open_budget_values_money_check" CHECK ("open_budget_values"."plan" >= 0 and "open_budget_values"."fact" >= 0)
);
--> statement-breakpoint
ALTER TABLE "open_budget_entries" ADD CONSTRAINT "open_budget_entries_classifier_id_open_budget_classifiers_id_fk" FOREIGN KEY ("classifier_id") REFERENCES "public"."open_budget_classifiers"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "open_budget_values" ADD CONSTRAINT "open_budget_values_period_id_open_budget_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."open_budget_periods"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "open_budget_values" ADD CONSTRAINT "open_budget_values_entry_id_open_budget_entries_id_fk" FOREIGN KEY ("entry_id") REFERENCES "public"."open_budget_entries"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "open_budget_classifiers_order_index" ON "open_budget_classifiers" USING btree ("type","sort_order","id");--> statement-breakpoint
CREATE INDEX "open_budget_entries_classifier_order_index" ON "open_budget_entries" USING btree ("classifier_id","sort_order","id");--> statement-breakpoint
CREATE INDEX "open_budget_official_projections_fetched_index" ON "open_budget_official_projections" USING btree ("fetched_at","budget_id");--> statement-breakpoint
CREATE UNIQUE INDEX "open_budget_periods_year_quarter_unique" ON "open_budget_periods" USING btree ("year","quarter");--> statement-breakpoint
CREATE INDEX "open_budget_periods_order_index" ON "open_budget_periods" USING btree ("year","quarter","id");--> statement-breakpoint
CREATE INDEX "open_budget_values_entry_index" ON "open_budget_values" USING btree ("entry_id","period_id");