CREATE TYPE "public"."document_bulk_row_state" AS ENUM('waiting', 'creating', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."document_bulk_run_state" AS ENUM('queued', 'running', 'completed', 'completed-with-errors');--> statement-breakpoint
CREATE TABLE "document_bulk_rows" (
	"run_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"state" "document_bulk_row_state" NOT NULL,
	"document_id" uuid,
	"error" text,
	CONSTRAINT "document_bulk_rows_primary" PRIMARY KEY("run_id","position"),
	CONSTRAINT "document_bulk_rows_position_check" CHECK ("document_bulk_rows"."position" >= 0),
	CONSTRAINT "document_bulk_rows_result_check" CHECK ((
        ("document_bulk_rows"."state" in ('waiting', 'creating') and "document_bulk_rows"."document_id" is null and "document_bulk_rows"."error" is null)
        or ("document_bulk_rows"."state" = 'succeeded' and "document_bulk_rows"."document_id" is not null and "document_bulk_rows"."error" is null)
        or ("document_bulk_rows"."state" = 'failed' and "document_bulk_rows"."document_id" is null and length(btrim("document_bulk_rows"."error")) > 0)
      ))
);
--> statement-breakpoint
CREATE TABLE "document_bulk_runs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"idempotency_key" varchar(200) NOT NULL,
	"state" "document_bulk_run_state" NOT NULL,
	"input" jsonb NOT NULL,
	"actor" jsonb NOT NULL,
	"request_id" varchar(500) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	CONSTRAINT "document_bulk_runs_idempotency_check" CHECK ("document_bulk_runs"."idempotency_key" ~ '^[A-Za-z0-9][A-Za-z0-9:._-]*$'),
	CONSTRAINT "document_bulk_runs_lifecycle_check" CHECK ((
        ("document_bulk_runs"."state" = 'queued' and "document_bulk_runs"."started_at" is null and "document_bulk_runs"."completed_at" is null)
        or ("document_bulk_runs"."state" = 'running' and "document_bulk_runs"."started_at" is not null and "document_bulk_runs"."completed_at" is null)
        or ("document_bulk_runs"."state" in ('completed', 'completed-with-errors') and "document_bulk_runs"."started_at" is not null and "document_bulk_runs"."completed_at" is not null)
      ))
);
--> statement-breakpoint
ALTER TABLE "document_bulk_rows" ADD CONSTRAINT "document_bulk_rows_run_id_document_bulk_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."document_bulk_runs"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "document_bulk_rows" ADD CONSTRAINT "document_bulk_rows_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "document_bulk_rows_state_index" ON "document_bulk_rows" USING btree ("run_id","state","position");--> statement-breakpoint
CREATE UNIQUE INDEX "document_bulk_runs_idempotency_unique" ON "document_bulk_runs" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "document_bulk_runs_state_index" ON "document_bulk_runs" USING btree ("state","created_at","id");