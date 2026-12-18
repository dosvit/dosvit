CREATE TYPE "public"."e_data_spending_import_run_state" AS ENUM('running', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."e_data_spending_import_trigger" AS ENUM('fixture', 'scheduled', 'manual', 'migration');--> statement-breakpoint
CREATE TYPE "public"."e_data_spending_owner_kind" AS ENUM('community-structure', 'enterprise');--> statement-breakpoint
CREATE TYPE "public"."e_data_spending_rejection_reason" AS ENUM('invalid-source-record', 'amount-minor-units-mismatch', 'unsupported-currency-scale', 'owner-mismatch');--> statement-breakpoint
CREATE TYPE "public"."e_data_spending_source_kind" AS ENUM('transaction', 'contract');--> statement-breakpoint
CREATE TABLE "e_data_spending_contract_owners" (
	"contract_id" uuid NOT NULL,
	"kind" "e_data_spending_owner_kind" NOT NULL,
	"owner_id" uuid NOT NULL,
	"edrpou" varchar(32) NOT NULL,
	"title" varchar(500) NOT NULL,
	"public_path" varchar(2048),
	"first_observed_at" timestamp with time zone NOT NULL,
	"last_observed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "e_data_spending_contract_owners_primary_key" PRIMARY KEY("contract_id","kind","owner_id"),
	CONSTRAINT "e_data_spending_contract_owners_timestamp_check" CHECK ("e_data_spending_contract_owners"."last_observed_at" >= "e_data_spending_contract_owners"."first_observed_at")
);
--> statement-breakpoint
CREATE TABLE "e_data_spending_contracts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"source_id" varchar(300) NOT NULL,
	"disposer_edrpou" varchar(32) NOT NULL,
	"document_number" varchar(500) NOT NULL,
	"document_date" date,
	"signed_date" date,
	"subject" text NOT NULL,
	"reason" text,
	"amount" numeric NOT NULL,
	"currency" varchar(16) NOT NULL,
	"contractors" jsonb NOT NULL,
	"external_url" text,
	"source_hash" varchar(64) NOT NULL,
	"adapter_contract_version" varchar(100) NOT NULL,
	"first_fetched_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL,
	"last_import_run_id" uuid NOT NULL,
	"is_current" boolean NOT NULL,
	CONSTRAINT "e_data_spending_contracts_money_check" CHECK ("e_data_spending_contracts"."amount" >= 0 and length(btrim("e_data_spending_contracts"."currency")) between 1 and 16),
	CONSTRAINT "e_data_spending_contracts_source_check" CHECK (length(btrim("e_data_spending_contracts"."source_id")) between 1 and 300
        and "e_data_spending_contracts"."source_id" = btrim("e_data_spending_contracts"."source_id")
        and "e_data_spending_contracts"."source_hash" ~ '^[a-f0-9]{64}$'
        and length(btrim("e_data_spending_contracts"."adapter_contract_version")) between 1 and 100
        and "e_data_spending_contracts"."last_seen_at" >= "e_data_spending_contracts"."first_fetched_at"),
	CONSTRAINT "e_data_spending_contracts_external_url_check" CHECK ("e_data_spending_contracts"."external_url" is null or (
        length("e_data_spending_contracts"."external_url") between 1 and 4096
        and "e_data_spending_contracts"."external_url" ~ '^https://'
        and "e_data_spending_contracts"."external_url" !~ '^https://[^/@]+@'
      ))
);
--> statement-breakpoint
CREATE TABLE "e_data_spending_import_checkpoints" (
	"source_kind" "e_data_spending_source_kind" NOT NULL,
	"owner_edrpou" varchar(32) NOT NULL,
	"adapter_contract_version" varchar(100) NOT NULL,
	"scope_fingerprint" varchar(64) NOT NULL,
	"continuation_token" varchar(1000),
	"last_import_run_id" uuid NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "e_data_spending_import_checkpoints_primary_key" PRIMARY KEY("source_kind","owner_edrpou","adapter_contract_version"),
	CONSTRAINT "e_data_spending_import_checkpoints_strings_check" CHECK (length(btrim("e_data_spending_import_checkpoints"."owner_edrpou")) between 1 and 32
        and "e_data_spending_import_checkpoints"."owner_edrpou" = btrim("e_data_spending_import_checkpoints"."owner_edrpou")
        and length(btrim("e_data_spending_import_checkpoints"."adapter_contract_version")) between 1 and 100
        and "e_data_spending_import_checkpoints"."adapter_contract_version" = btrim("e_data_spending_import_checkpoints"."adapter_contract_version")
        and "e_data_spending_import_checkpoints"."scope_fingerprint" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "e_data_spending_import_rejections" (
	"id" uuid PRIMARY KEY NOT NULL,
	"import_run_id" uuid NOT NULL,
	"source_kind" "e_data_spending_source_kind" NOT NULL,
	"source_id_hash" varchar(64) NOT NULL,
	"reason_code" "e_data_spending_rejection_reason" NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	CONSTRAINT "e_data_spending_import_rejections_hash_check" CHECK ("e_data_spending_import_rejections"."source_id_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "e_data_spending_import_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"idempotency_key" varchar(300) NOT NULL,
	"source_kind" "e_data_spending_source_kind" NOT NULL,
	"trigger" "e_data_spending_import_trigger" NOT NULL,
	"scope_fingerprint" varchar(64) NOT NULL,
	"state" "e_data_spending_import_run_state" NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"fetched" integer NOT NULL,
	"accepted" integer NOT NULL,
	"updated" integer NOT NULL,
	"unchanged" integer NOT NULL,
	"rejected" integer NOT NULL,
	"adapter_contract_version" varchar(100) NOT NULL,
	"failure_code" varchar(100),
	CONSTRAINT "e_data_spending_import_runs_strings_check" CHECK (length(btrim("e_data_spending_import_runs"."idempotency_key")) between 1 and 300
        and "e_data_spending_import_runs"."idempotency_key" = btrim("e_data_spending_import_runs"."idempotency_key")
        and "e_data_spending_import_runs"."scope_fingerprint" ~ '^[a-f0-9]{64}$'
        and length(btrim("e_data_spending_import_runs"."adapter_contract_version")) between 1 and 100
        and "e_data_spending_import_runs"."adapter_contract_version" = btrim("e_data_spending_import_runs"."adapter_contract_version")),
	CONSTRAINT "e_data_spending_import_runs_counters_check" CHECK ("e_data_spending_import_runs"."fetched" >= 0 and "e_data_spending_import_runs"."accepted" >= 0 and "e_data_spending_import_runs"."updated" >= 0
        and "e_data_spending_import_runs"."unchanged" >= 0 and "e_data_spending_import_runs"."rejected" >= 0),
	CONSTRAINT "e_data_spending_import_runs_state_check" CHECK ((
        "e_data_spending_import_runs"."state" = 'running' and "e_data_spending_import_runs"."finished_at" is null and "e_data_spending_import_runs"."failure_code" is null
      ) or (
        "e_data_spending_import_runs"."state" = 'succeeded' and "e_data_spending_import_runs"."finished_at" is not null
        and "e_data_spending_import_runs"."finished_at" >= "e_data_spending_import_runs"."started_at" and "e_data_spending_import_runs"."failure_code" is null
      ) or (
        "e_data_spending_import_runs"."state" = 'failed' and "e_data_spending_import_runs"."finished_at" is not null
        and "e_data_spending_import_runs"."finished_at" >= "e_data_spending_import_runs"."started_at"
        and length(btrim("e_data_spending_import_runs"."failure_code")) between 1 and 100
      ))
);
--> statement-breakpoint
CREATE TABLE "e_data_spending_settings" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"about_json" jsonb NOT NULL,
	"about_html" text NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "e_data_spending_settings_singleton_check" CHECK ("e_data_spending_settings"."singleton" = true),
	CONSTRAINT "e_data_spending_settings_revision_check" CHECK ("e_data_spending_settings"."revision" >= 0),
	CONSTRAINT "e_data_spending_settings_timestamp_check" CHECK ("e_data_spending_settings"."updated_at" >= "e_data_spending_settings"."created_at")
);
--> statement-breakpoint
CREATE TABLE "e_data_spending_transaction_owners" (
	"transaction_id" uuid NOT NULL,
	"kind" "e_data_spending_owner_kind" NOT NULL,
	"owner_id" uuid NOT NULL,
	"edrpou" varchar(32) NOT NULL,
	"title" varchar(500) NOT NULL,
	"public_path" varchar(2048),
	"first_observed_at" timestamp with time zone NOT NULL,
	"last_observed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "e_data_spending_transaction_owners_primary_key" PRIMARY KEY("transaction_id","kind","owner_id"),
	CONSTRAINT "e_data_spending_transaction_owners_timestamp_check" CHECK ("e_data_spending_transaction_owners"."last_observed_at" >= "e_data_spending_transaction_owners"."first_observed_at")
);
--> statement-breakpoint
CREATE TABLE "e_data_spending_transactions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"source_id" varchar(300) NOT NULL,
	"document_number" varchar(500),
	"document_date" date,
	"transaction_date" timestamp with time zone NOT NULL,
	"payment_type" varchar(200),
	"source_name" varchar(500),
	"amount" numeric NOT NULL,
	"currency" varchar(16) NOT NULL,
	"payer_edrpou" varchar(32) NOT NULL,
	"payer_name" varchar(1000) NOT NULL,
	"recipient_edrpou" varchar(32) NOT NULL,
	"recipient_name" varchar(1000) NOT NULL,
	"payment_details" text NOT NULL,
	"additional_details" text,
	"external_url" text,
	"source_hash" varchar(64) NOT NULL,
	"adapter_contract_version" varchar(100) NOT NULL,
	"first_fetched_at" timestamp with time zone NOT NULL,
	"last_seen_at" timestamp with time zone NOT NULL,
	"last_import_run_id" uuid NOT NULL,
	"is_current" boolean NOT NULL,
	CONSTRAINT "e_data_spending_transactions_money_check" CHECK ("e_data_spending_transactions"."amount" >= 0 and length(btrim("e_data_spending_transactions"."currency")) between 1 and 16),
	CONSTRAINT "e_data_spending_transactions_source_check" CHECK (length(btrim("e_data_spending_transactions"."source_id")) between 1 and 300
        and "e_data_spending_transactions"."source_id" = btrim("e_data_spending_transactions"."source_id")
        and "e_data_spending_transactions"."source_hash" ~ '^[a-f0-9]{64}$'
        and length(btrim("e_data_spending_transactions"."adapter_contract_version")) between 1 and 100
        and "e_data_spending_transactions"."last_seen_at" >= "e_data_spending_transactions"."first_fetched_at"),
	CONSTRAINT "e_data_spending_transactions_external_url_check" CHECK ("e_data_spending_transactions"."external_url" is null or (
        length("e_data_spending_transactions"."external_url") between 1 and 4096
        and "e_data_spending_transactions"."external_url" ~ '^https://'
        and "e_data_spending_transactions"."external_url" !~ '^https://[^/@]+@'
      ))
);
--> statement-breakpoint
ALTER TABLE "e_data_spending_contract_owners" ADD CONSTRAINT "e_data_spending_contract_owners_contract_id_e_data_spending_contracts_id_fk" FOREIGN KEY ("contract_id") REFERENCES "public"."e_data_spending_contracts"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "e_data_spending_contracts" ADD CONSTRAINT "e_data_spending_contracts_last_import_run_id_e_data_spending_import_runs_id_fk" FOREIGN KEY ("last_import_run_id") REFERENCES "public"."e_data_spending_import_runs"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "e_data_spending_import_checkpoints" ADD CONSTRAINT "e_data_spending_import_checkpoints_last_import_run_id_e_data_spending_import_runs_id_fk" FOREIGN KEY ("last_import_run_id") REFERENCES "public"."e_data_spending_import_runs"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "e_data_spending_import_rejections" ADD CONSTRAINT "e_data_spending_import_rejections_import_run_id_e_data_spending_import_runs_id_fk" FOREIGN KEY ("import_run_id") REFERENCES "public"."e_data_spending_import_runs"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "e_data_spending_transaction_owners" ADD CONSTRAINT "e_data_spending_transaction_owners_transaction_id_e_data_spending_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."e_data_spending_transactions"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "e_data_spending_transactions" ADD CONSTRAINT "e_data_spending_transactions_last_import_run_id_e_data_spending_import_runs_id_fk" FOREIGN KEY ("last_import_run_id") REFERENCES "public"."e_data_spending_import_runs"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "e_data_spending_contract_owners_owner_index" ON "e_data_spending_contract_owners" USING btree ("kind","owner_id","contract_id");--> statement-breakpoint
CREATE UNIQUE INDEX "e_data_spending_contracts_source_id_unique" ON "e_data_spending_contracts" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "e_data_spending_contracts_public_date_index" ON "e_data_spending_contracts" USING btree ("is_current","signed_date","id");--> statement-breakpoint
CREATE INDEX "e_data_spending_contracts_currency_amount_index" ON "e_data_spending_contracts" USING btree ("is_current","currency","amount");--> statement-breakpoint
CREATE INDEX "e_data_spending_contracts_disposer_index" ON "e_data_spending_contracts" USING btree ("disposer_edrpou","is_current");--> statement-breakpoint
CREATE UNIQUE INDEX "e_data_spending_import_rejections_identity_unique" ON "e_data_spending_import_rejections" USING btree ("import_run_id","source_kind","source_id_hash","reason_code");--> statement-breakpoint
CREATE UNIQUE INDEX "e_data_spending_import_runs_idempotency_key_unique" ON "e_data_spending_import_runs" USING btree ("idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "e_data_spending_import_runs_single_running_source_unique" ON "e_data_spending_import_runs" USING btree ("source_kind") WHERE "e_data_spending_import_runs"."state" = 'running';--> statement-breakpoint
CREATE INDEX "e_data_spending_import_runs_source_started_index" ON "e_data_spending_import_runs" USING btree ("source_kind","started_at","id");--> statement-breakpoint
CREATE INDEX "e_data_spending_transaction_owners_owner_index" ON "e_data_spending_transaction_owners" USING btree ("kind","owner_id","transaction_id");--> statement-breakpoint
CREATE UNIQUE INDEX "e_data_spending_transactions_source_id_unique" ON "e_data_spending_transactions" USING btree ("source_id");--> statement-breakpoint
CREATE INDEX "e_data_spending_transactions_public_date_index" ON "e_data_spending_transactions" USING btree ("is_current","transaction_date","id");--> statement-breakpoint
CREATE INDEX "e_data_spending_transactions_currency_amount_index" ON "e_data_spending_transactions" USING btree ("is_current","currency","amount");--> statement-breakpoint
CREATE INDEX "e_data_spending_transactions_recipient_index" ON "e_data_spending_transactions" USING btree ("recipient_edrpou","is_current");