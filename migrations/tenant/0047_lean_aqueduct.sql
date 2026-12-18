CREATE TABLE "petition_legacy_provenance" (
	"petition_id" uuid PRIMARY KEY NOT NULL,
	"legacy_number" integer,
	"legacy_number_backup" integer,
	CONSTRAINT "petition_legacy_provenance_number_check" CHECK (("petition_legacy_provenance"."legacy_number" is null or "petition_legacy_provenance"."legacy_number" > 0)
        and ("petition_legacy_provenance"."legacy_number_backup" is null or "petition_legacy_provenance"."legacy_number_backup" > 0))
);
--> statement-breakpoint
ALTER TABLE "petition_legacy_provenance" ADD CONSTRAINT "petition_legacy_provenance_petition_id_petitions_id_fk" FOREIGN KEY ("petition_id") REFERENCES "public"."petitions"("id") ON DELETE restrict ON UPDATE restrict;