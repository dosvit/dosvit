CREATE TABLE "municipality_import_records" (
	"feature" text NOT NULL,
	"collection" text NOT NULL,
	"ordinal" integer NOT NULL,
	"value" jsonb NOT NULL,
	"imported_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "municipality_import_record_key" ON "municipality_import_records" USING btree ("feature","collection","ordinal");