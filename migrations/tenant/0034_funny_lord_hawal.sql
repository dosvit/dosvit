DROP INDEX "community_structure_terms_role_index";--> statement-breakpoint
ALTER TABLE "community_structure_elected_terms" ADD COLUMN "office_status" "community_structure_office_status";--> statement-breakpoint
UPDATE "community_structure_elected_terms" AS term
SET "office_status" = CASE
  WHEN unit."office_status" = 'former'
    OR (term."ends_on" IS NOT NULL AND term."ends_on" < CURRENT_DATE)
    THEN 'former'::"community_structure_office_status"
  ELSE 'current'::"community_structure_office_status"
END
FROM "community_structure_units" AS unit
WHERE unit."id" = term."person_id";--> statement-breakpoint
ALTER TABLE "community_structure_elected_terms" ALTER COLUMN "office_status" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "community_structure_terms_role_index" ON "community_structure_elected_terms" USING btree ("role","office_status","ends_on");
