CREATE TABLE "community_structure_commissions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" varchar(300) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "community_structure_commissions_title_check" CHECK (length(btrim("community_structure_commissions"."title")) > 0 and "community_structure_commissions"."title" = btrim("community_structure_commissions"."title"))
);
--> statement-breakpoint
CREATE TABLE "community_structure_parties" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" varchar(300) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "community_structure_parties_title_check" CHECK (length(btrim("community_structure_parties"."title")) > 0 and "community_structure_parties"."title" = btrim("community_structure_parties"."title"))
);
--> statement-breakpoint
CREATE TABLE "community_structure_unit_documents" (
	"unit_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"sort_order" integer NOT NULL,
	CONSTRAINT "community_structure_unit_documents_primary" PRIMARY KEY("unit_id","document_id"),
	CONSTRAINT "community_structure_unit_documents_sort_check" CHECK ("community_structure_unit_documents"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "community_structure_unit_files" (
	"id" uuid PRIMARY KEY NOT NULL,
	"unit_id" uuid NOT NULL,
	"object_id" uuid NOT NULL,
	"title" varchar(300),
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "community_structure_unit_files_title_check" CHECK ("community_structure_unit_files"."title" is null or (length(btrim("community_structure_unit_files"."title")) > 0 and "community_structure_unit_files"."title" = btrim("community_structure_unit_files"."title"))),
	CONSTRAINT "community_structure_unit_files_sort_check" CHECK ("community_structure_unit_files"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "community_structure_unit_reports" (
	"id" uuid PRIMARY KEY NOT NULL,
	"unit_id" uuid NOT NULL,
	"object_id" uuid NOT NULL,
	"title" varchar(300),
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "community_structure_unit_reports_title_check" CHECK ("community_structure_unit_reports"."title" is null or (length(btrim("community_structure_unit_reports"."title")) > 0 and "community_structure_unit_reports"."title" = btrim("community_structure_unit_reports"."title"))),
	CONSTRAINT "community_structure_unit_reports_sort_check" CHECK ("community_structure_unit_reports"."sort_order" >= 0)
);
--> statement-breakpoint
ALTER TABLE "community_structure_elected_terms" ADD COLUMN "party_id" uuid;--> statement-breakpoint
ALTER TABLE "community_structure_elected_terms" ADD COLUMN "commission_id" uuid;--> statement-breakpoint
ALTER TABLE "community_structure_units" ADD COLUMN "photo_object_id" uuid;--> statement-breakpoint
INSERT INTO "community_structure_parties" ("id", "title", "created_at", "updated_at")
SELECT gen_random_uuid(), source."title", statement_timestamp(), statement_timestamp()
FROM (
	SELECT DISTINCT ON (lower(btrim("party_name"))) btrim("party_name") AS "title"
	FROM "community_structure_elected_terms"
	WHERE "party_name" IS NOT NULL AND length(btrim("party_name")) > 0
	ORDER BY lower(btrim("party_name")), btrim("party_name")
) AS source;--> statement-breakpoint
INSERT INTO "community_structure_commissions" ("id", "title", "created_at", "updated_at")
SELECT gen_random_uuid(), source."title", statement_timestamp(), statement_timestamp()
FROM (
	SELECT DISTINCT ON (lower(btrim("commission_name"))) btrim("commission_name") AS "title"
	FROM "community_structure_elected_terms"
	WHERE "commission_name" IS NOT NULL AND length(btrim("commission_name")) > 0
	ORDER BY lower(btrim("commission_name")), btrim("commission_name")
) AS source;--> statement-breakpoint
UPDATE "community_structure_elected_terms" AS term
SET "party_id" = party."id"
FROM "community_structure_parties" AS party
WHERE term."party_name" IS NOT NULL
	AND lower(btrim(term."party_name")) = lower(party."title");--> statement-breakpoint
UPDATE "community_structure_elected_terms" AS term
SET "commission_id" = commission."id"
FROM "community_structure_commissions" AS commission
WHERE term."commission_name" IS NOT NULL
	AND lower(btrim(term."commission_name")) = lower(commission."title");--> statement-breakpoint
ALTER TABLE "community_structure_unit_documents" ADD CONSTRAINT "community_structure_unit_documents_unit_id_community_structure_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."community_structure_units"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "community_structure_unit_files" ADD CONSTRAINT "community_structure_unit_files_unit_id_community_structure_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."community_structure_units"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "community_structure_unit_files" ADD CONSTRAINT "community_structure_unit_files_object_id_stored_objects_id_fk" FOREIGN KEY ("object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "community_structure_unit_reports" ADD CONSTRAINT "community_structure_unit_reports_unit_id_community_structure_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."community_structure_units"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "community_structure_unit_reports" ADD CONSTRAINT "community_structure_unit_reports_object_id_stored_objects_id_fk" FOREIGN KEY ("object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "community_structure_commissions_title_unique" ON "community_structure_commissions" USING btree (lower("title"));--> statement-breakpoint
CREATE UNIQUE INDEX "community_structure_parties_title_unique" ON "community_structure_parties" USING btree (lower("title"));--> statement-breakpoint
CREATE UNIQUE INDEX "community_structure_unit_documents_order_unique" ON "community_structure_unit_documents" USING btree ("unit_id","sort_order");--> statement-breakpoint
CREATE INDEX "community_structure_unit_documents_document_index" ON "community_structure_unit_documents" USING btree ("document_id","unit_id");--> statement-breakpoint
CREATE UNIQUE INDEX "community_structure_unit_files_object_unique" ON "community_structure_unit_files" USING btree ("unit_id","object_id");--> statement-breakpoint
CREATE UNIQUE INDEX "community_structure_unit_files_order_unique" ON "community_structure_unit_files" USING btree ("unit_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "community_structure_unit_reports_object_unique" ON "community_structure_unit_reports" USING btree ("unit_id","object_id");--> statement-breakpoint
CREATE UNIQUE INDEX "community_structure_unit_reports_order_unique" ON "community_structure_unit_reports" USING btree ("unit_id","sort_order");--> statement-breakpoint
ALTER TABLE "community_structure_elected_terms" ADD CONSTRAINT "community_structure_elected_terms_party_id_community_structure_parties_id_fk" FOREIGN KEY ("party_id") REFERENCES "public"."community_structure_parties"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "community_structure_elected_terms" ADD CONSTRAINT "community_structure_elected_terms_commission_id_community_structure_commissions_id_fk" FOREIGN KEY ("commission_id") REFERENCES "public"."community_structure_commissions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "community_structure_units" ADD CONSTRAINT "community_structure_units_photo_object_id_stored_objects_id_fk" FOREIGN KEY ("photo_object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "community_structure_elected_terms" DROP COLUMN "party_name";--> statement-breakpoint
ALTER TABLE "community_structure_elected_terms" DROP COLUMN "commission_name";
