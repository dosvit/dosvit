CREATE TABLE "participation_budget_legacy_imports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"scope_id" text NOT NULL,
	"source_version" varchar(120) NOT NULL,
	"source_commit" varchar(40) NOT NULL,
	"schema_fingerprint" varchar(64) NOT NULL,
	"assignment_state" varchar(16) NOT NULL,
	"link_history_coverage" varchar(16) NOT NULL,
	"provider_snapshot_coverage" varchar(16) NOT NULL,
	"provider_state" jsonb NOT NULL,
	"source_captured_at" timestamp with time zone NOT NULL,
	"records_checksum" varchar(64) NOT NULL,
	"imported_at" timestamp with time zone NOT NULL,
	CONSTRAINT "participation_budget_legacy_imports_values_check" CHECK ("participation_budget_legacy_imports"."source_commit" ~ '^[0-9a-f]{40}$'
        and "participation_budget_legacy_imports"."schema_fingerprint" ~ '^[0-9a-f]{64}$'
        and "participation_budget_legacy_imports"."records_checksum" ~ '^[0-9a-f]{64}$'
        and "participation_budget_legacy_imports"."assignment_state" in ('active', 'inactive')
        and "participation_budget_legacy_imports"."link_history_coverage" in ('unavailable', 'partial')
        and "participation_budget_legacy_imports"."provider_snapshot_coverage" in ('none', 'sampled'))
);
--> statement-breakpoint
CREATE TABLE "participation_budget_legacy_records" (
	"id" uuid PRIMARY KEY NOT NULL,
	"import_id" uuid NOT NULL,
	"parent_id" uuid,
	"record_type" varchar(32) NOT NULL,
	"legacy_id" text NOT NULL,
	"position" integer NOT NULL,
	"payload" jsonb NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	CONSTRAINT "participation_budget_legacy_records_values_check" CHECK ("participation_budget_legacy_records"."position" >= 0 and "participation_budget_legacy_records"."record_type" in (
        'link-current', 'link-change', 'provider-snapshot',
        'provider-stage', 'provider-project'
      ))
);
--> statement-breakpoint
ALTER TABLE "participation_budget_legacy_records" ADD CONSTRAINT "participation_budget_legacy_records_import_id_participation_budget_legacy_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."participation_budget_legacy_imports"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "participation_budget_legacy_imports_scope_unique" ON "participation_budget_legacy_imports" USING btree ("scope_id");--> statement-breakpoint
CREATE UNIQUE INDEX "participation_budget_legacy_records_identity_unique" ON "participation_budget_legacy_records" USING btree ("import_id","record_type","legacy_id");--> statement-breakpoint
CREATE INDEX "participation_budget_legacy_records_order_index" ON "participation_budget_legacy_records" USING btree ("import_id","record_type","position","id");--> statement-breakpoint
CREATE INDEX "participation_budget_legacy_records_parent_index" ON "participation_budget_legacy_records" USING btree ("parent_id");
