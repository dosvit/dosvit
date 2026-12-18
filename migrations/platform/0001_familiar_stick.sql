CREATE TYPE "public"."tenant_migration_ledger_status" AS ENUM('running', 'applied', 'failed');--> statement-breakpoint
CREATE TABLE "tenant_migration_ledger" (
	"municipality_id" uuid NOT NULL,
	"database_name" varchar(63) NOT NULL,
	"migration_id" varchar(200) NOT NULL,
	"migration_order" integer NOT NULL,
	"migration_timestamp" bigint NOT NULL,
	"checksum" varchar(64) NOT NULL,
	"status" "tenant_migration_ledger_status" NOT NULL,
	"attempt_count" integer NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "tenant_migration_ledger_primary_key" PRIMARY KEY("municipality_id","database_name","migration_id")
);
--> statement-breakpoint
ALTER TABLE "tenant_migration_ledger" ADD CONSTRAINT "tenant_migration_ledger_municipality_id_municipalities_id_fk" FOREIGN KEY ("municipality_id") REFERENCES "public"."municipalities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tenant_migration_ledger_status_index" ON "tenant_migration_ledger" USING btree ("status");--> statement-breakpoint
CREATE INDEX "tenant_migration_ledger_municipality_index" ON "tenant_migration_ledger" USING btree ("municipality_id");