CREATE TABLE "identity_reconciliation_journal" (
	"checksum" varchar(64) PRIMARY KEY NOT NULL,
	"status" varchar(20) NOT NULL,
	"outcome" varchar(20) NOT NULL,
	"change_count" integer NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone NOT NULL,
	CONSTRAINT "identity_reconciliation_journal_status_check" CHECK ("identity_reconciliation_journal"."status" in ('applied')),
	CONSTRAINT "identity_reconciliation_journal_outcome_check" CHECK ("identity_reconciliation_journal"."outcome" in ('changed', 'unchanged'))
);
