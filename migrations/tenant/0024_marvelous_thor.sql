CREATE TYPE "public"."prozorro_import_run_state" AS ENUM('running', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."prozorro_tender_owner_kind" AS ENUM('community-structure', 'enterprise');--> statement-breakpoint
CREATE TYPE "public"."prozorro_tender_status_group" AS ENUM('active', 'completed', 'unsuccessful', 'cancelled', 'other');--> statement-breakpoint
CREATE TABLE "prozorro_tender_import_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"idempotency_key" varchar(300) NOT NULL,
	"state" "prozorro_import_run_state" NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"discovered" integer NOT NULL,
	"fetched" integer NOT NULL,
	"created" integer NOT NULL,
	"updated" integer NOT NULL,
	"unchanged" integer NOT NULL,
	"rejected" integer NOT NULL,
	"retired" integer NOT NULL,
	"failure_code" varchar(100),
	CONSTRAINT "prozorro_tender_import_runs_idempotency_key_check" CHECK (length(btrim("prozorro_tender_import_runs"."idempotency_key")) between 1 and 300 and "prozorro_tender_import_runs"."idempotency_key" = btrim("prozorro_tender_import_runs"."idempotency_key")),
	CONSTRAINT "prozorro_tender_import_runs_counters_check" CHECK ("prozorro_tender_import_runs"."discovered" >= 0 and "prozorro_tender_import_runs"."fetched" >= 0 and "prozorro_tender_import_runs"."created" >= 0 and "prozorro_tender_import_runs"."updated" >= 0 and "prozorro_tender_import_runs"."unchanged" >= 0 and "prozorro_tender_import_runs"."rejected" >= 0 and "prozorro_tender_import_runs"."retired" >= 0),
	CONSTRAINT "prozorro_tender_import_runs_state_check" CHECK ((
        "prozorro_tender_import_runs"."state" = 'running'
        and "prozorro_tender_import_runs"."finished_at" is null
        and "prozorro_tender_import_runs"."failure_code" is null
      ) or (
        "prozorro_tender_import_runs"."state" = 'succeeded'
        and "prozorro_tender_import_runs"."finished_at" is not null
        and "prozorro_tender_import_runs"."finished_at" >= "prozorro_tender_import_runs"."started_at"
        and "prozorro_tender_import_runs"."failure_code" is null
      ) or (
        "prozorro_tender_import_runs"."state" = 'failed'
        and "prozorro_tender_import_runs"."finished_at" is not null
        and "prozorro_tender_import_runs"."finished_at" >= "prozorro_tender_import_runs"."started_at"
        and "prozorro_tender_import_runs"."failure_code" is not null
        and length(btrim("prozorro_tender_import_runs"."failure_code")) between 1 and 100
        and "prozorro_tender_import_runs"."failure_code" = btrim("prozorro_tender_import_runs"."failure_code")
      ))
);
--> statement-breakpoint
CREATE TABLE "prozorro_tender_owners" (
	"tender_id" uuid NOT NULL,
	"kind" "prozorro_tender_owner_kind" NOT NULL,
	"owner_id" uuid NOT NULL,
	"edrpou" varchar(32) NOT NULL,
	"title" varchar(500) NOT NULL,
	"public_path" varchar(2048),
	CONSTRAINT "prozorro_tender_owners_primary_key" PRIMARY KEY("tender_id","kind","owner_id"),
	CONSTRAINT "prozorro_tender_owners_strings_check" CHECK (length(btrim("prozorro_tender_owners"."edrpou")) between 1 and 32
        and "prozorro_tender_owners"."edrpou" = btrim("prozorro_tender_owners"."edrpou")
        and length(btrim("prozorro_tender_owners"."title")) between 1 and 500
        and "prozorro_tender_owners"."title" = btrim("prozorro_tender_owners"."title")),
	CONSTRAINT "prozorro_tender_owners_public_path_check" CHECK ("prozorro_tender_owners"."public_path" is null or (
        length("prozorro_tender_owners"."public_path") between 1 and 2048
        and "prozorro_tender_owners"."public_path" ~ '^/[^/]'
      ))
);
--> statement-breakpoint
CREATE TABLE "prozorro_tender_settings" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"related_documents_tag_id" uuid,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "prozorro_tender_settings_singleton_check" CHECK ("prozorro_tender_settings"."singleton" = true),
	CONSTRAINT "prozorro_tender_settings_revision_check" CHECK ("prozorro_tender_settings"."revision" >= 0),
	CONSTRAINT "prozorro_tender_settings_timestamp_check" CHECK ("prozorro_tender_settings"."updated_at" >= "prozorro_tender_settings"."created_at")
);
--> statement-breakpoint
CREATE TABLE "prozorro_tenders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"source_id" varchar(200) NOT NULL,
	"tender_id" varchar(200) NOT NULL,
	"title" varchar(4000) NOT NULL,
	"description" text,
	"procuring_entity_edrpou" varchar(32) NOT NULL,
	"status" varchar(200) NOT NULL,
	"status_group" "prozorro_tender_status_group" NOT NULL,
	"procurement_method" varchar(200) NOT NULL,
	"procurement_method_type" varchar(200) NOT NULL,
	"number_of_bids" integer,
	"published_at" timestamp with time zone,
	"source_modified_at" timestamp with time zone NOT NULL,
	"enquiry_period_start_at" timestamp with time zone,
	"enquiry_period_end_at" timestamp with time zone,
	"tender_period_start_at" timestamp with time zone,
	"tender_period_end_at" timestamp with time zone,
	"value_amount" numeric,
	"value_currency" varchar(16),
	"value_added_tax_included" boolean,
	"external_url" text NOT NULL,
	"source_payload_sha256" varchar(64) NOT NULL,
	"last_seen_import_run_id" uuid NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL,
	"is_current" boolean NOT NULL,
	CONSTRAINT "prozorro_tenders_strings_check" CHECK (length(btrim("prozorro_tenders"."source_id")) between 1 and 200
        and "prozorro_tenders"."source_id" = btrim("prozorro_tenders"."source_id")
        and length(btrim("prozorro_tenders"."tender_id")) between 1 and 200
        and "prozorro_tenders"."tender_id" = btrim("prozorro_tenders"."tender_id")
        and length(btrim("prozorro_tenders"."title")) between 1 and 4000
        and "prozorro_tenders"."title" = btrim("prozorro_tenders"."title")
        and length(btrim("prozorro_tenders"."procuring_entity_edrpou")) between 1 and 32
        and "prozorro_tenders"."procuring_entity_edrpou" = btrim("prozorro_tenders"."procuring_entity_edrpou")
        and length(btrim("prozorro_tenders"."status")) between 1 and 200
        and "prozorro_tenders"."status" = btrim("prozorro_tenders"."status")
        and length(btrim("prozorro_tenders"."procurement_method")) between 1 and 200
        and "prozorro_tenders"."procurement_method" = btrim("prozorro_tenders"."procurement_method")
        and length(btrim("prozorro_tenders"."procurement_method_type")) between 1 and 200
        and "prozorro_tenders"."procurement_method_type" = btrim("prozorro_tenders"."procurement_method_type")),
	CONSTRAINT "prozorro_tenders_number_of_bids_check" CHECK ("prozorro_tenders"."number_of_bids" is null or "prozorro_tenders"."number_of_bids" >= 0),
	CONSTRAINT "prozorro_tenders_enquiry_period_check" CHECK ("prozorro_tenders"."enquiry_period_start_at" is null or "prozorro_tenders"."enquiry_period_end_at" is null or "prozorro_tenders"."enquiry_period_end_at" >= "prozorro_tenders"."enquiry_period_start_at"),
	CONSTRAINT "prozorro_tenders_tender_period_check" CHECK ("prozorro_tenders"."tender_period_start_at" is null or "prozorro_tenders"."tender_period_end_at" is null or "prozorro_tenders"."tender_period_end_at" >= "prozorro_tenders"."tender_period_start_at"),
	CONSTRAINT "prozorro_tenders_value_check" CHECK ((
        "prozorro_tenders"."value_amount" is null
        and "prozorro_tenders"."value_currency" is null
        and "prozorro_tenders"."value_added_tax_included" is null
      ) or (
        "prozorro_tenders"."value_amount" is not null
        and "prozorro_tenders"."value_amount" >= 0
        and "prozorro_tenders"."value_currency" is not null
        and length(btrim("prozorro_tenders"."value_currency")) between 1 and 16
        and "prozorro_tenders"."value_currency" = btrim("prozorro_tenders"."value_currency")
      )),
	CONSTRAINT "prozorro_tenders_external_url_check" CHECK (length("prozorro_tenders"."external_url") between 1 and 4096
        and "prozorro_tenders"."external_url" ~ '^https://'
        and "prozorro_tenders"."external_url" !~ '^https://[^/@]+@'),
	CONSTRAINT "prozorro_tenders_source_payload_sha256_check" CHECK ("prozorro_tenders"."source_payload_sha256" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
ALTER TABLE "prozorro_tender_owners" ADD CONSTRAINT "prozorro_tender_owners_tender_id_prozorro_tenders_id_fk" FOREIGN KEY ("tender_id") REFERENCES "public"."prozorro_tenders"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "prozorro_tenders" ADD CONSTRAINT "prozorro_tenders_last_seen_import_run_id_prozorro_tender_import_runs_id_fk" FOREIGN KEY ("last_seen_import_run_id") REFERENCES "public"."prozorro_tender_import_runs"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "prozorro_tender_import_runs_idempotency_key_unique" ON "prozorro_tender_import_runs" USING btree ("idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "prozorro_tender_import_runs_single_running_unique" ON "prozorro_tender_import_runs" USING btree (((true))) WHERE "prozorro_tender_import_runs"."state" = 'running';--> statement-breakpoint
CREATE INDEX "prozorro_tender_import_runs_started_at_index" ON "prozorro_tender_import_runs" USING btree ("started_at","id");--> statement-breakpoint
CREATE INDEX "prozorro_tender_owners_owner_index" ON "prozorro_tender_owners" USING btree ("kind","owner_id","tender_id");--> statement-breakpoint
CREATE INDEX "prozorro_tender_owners_edrpou_index" ON "prozorro_tender_owners" USING btree ("edrpou","tender_id");--> statement-breakpoint
CREATE UNIQUE INDEX "prozorro_tenders_source_id_unique" ON "prozorro_tenders" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "prozorro_tenders_public_modified_index" ON "prozorro_tenders" USING btree ("is_current","source_modified_at","id");--> statement-breakpoint
CREATE INDEX "prozorro_tenders_public_status_index" ON "prozorro_tenders" USING btree ("is_current","status_group","status","id");--> statement-breakpoint
CREATE INDEX "prozorro_tenders_public_period_index" ON "prozorro_tenders" USING btree ("is_current","tender_period_start_at","tender_period_end_at","id");--> statement-breakpoint
CREATE INDEX "prozorro_tenders_edrpou_index" ON "prozorro_tenders" USING btree ("procuring_entity_edrpou","is_current","id");
