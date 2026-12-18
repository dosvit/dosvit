CREATE TYPE "public"."public_discussion_act_lifecycle_boundary" AS ENUM('open', 'close');--> statement-breakpoint
CREATE TYPE "public"."survey_lifecycle_boundary" AS ENUM('start', 'finish');--> statement-breakpoint
CREATE TABLE "public_discussion_act_lifecycle_intents" (
	"act_id" uuid NOT NULL,
	"boundary" "public_discussion_act_lifecycle_boundary" NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"processed_at" timestamp with time zone,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "public_discussion_act_lifecycle_intents_primary" PRIMARY KEY("act_id","boundary"),
	CONSTRAINT "public_discussion_act_lifecycle_intents_revision_check" CHECK ("public_discussion_act_lifecycle_intents"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "public_discussion_consultation_lifecycle_intents" (
	"consultation_id" uuid PRIMARY KEY NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"processed_at" timestamp with time zone,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "public_discussion_consultation_lifecycle_intents_revision_check" CHECK ("public_discussion_consultation_lifecycle_intents"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "survey_lifecycle_intents" (
	"survey_id" uuid NOT NULL,
	"boundary" "survey_lifecycle_boundary" NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"processed_at" timestamp with time zone,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "survey_lifecycle_intents_primary" PRIMARY KEY("survey_id","boundary"),
	CONSTRAINT "survey_lifecycle_intents_revision_check" CHECK ("survey_lifecycle_intents"."revision" >= 0)
);
--> statement-breakpoint
ALTER TABLE "public_discussion_act_lifecycle_intents" ADD CONSTRAINT "public_discussion_act_lifecycle_intents_act_id_public_discussion_acts_id_fk" FOREIGN KEY ("act_id") REFERENCES "public"."public_discussion_acts"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_consultation_lifecycle_intents" ADD CONSTRAINT "public_discussion_consultation_lifecycle_intents_consultation_id_public_discussion_consultations_id_fk" FOREIGN KEY ("consultation_id") REFERENCES "public"."public_discussion_consultations"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "survey_lifecycle_intents" ADD CONSTRAINT "survey_lifecycle_intents_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
INSERT INTO "public_discussion_act_lifecycle_intents" (
	"act_id",
	"boundary",
	"due_at",
	"processed_at",
	"revision",
	"created_at",
	"updated_at"
)
SELECT
	"id",
	"boundary",
	CASE "boundary"
		WHEN 'open'::"public_discussion_act_lifecycle_boundary" THEN "opens_at"
		ELSE "closes_at"
	END,
	NULL,
	0,
	"updated_at",
	"updated_at"
FROM "public_discussion_acts"
CROSS JOIN (
	VALUES
		('open'::"public_discussion_act_lifecycle_boundary"),
		('close'::"public_discussion_act_lifecycle_boundary")
) AS "boundaries"("boundary")
WHERE "lifecycle" IN ('scheduled', 'open');--> statement-breakpoint
INSERT INTO "public_discussion_consultation_lifecycle_intents" (
	"consultation_id",
	"due_at",
	"processed_at",
	"revision",
	"created_at",
	"updated_at"
)
SELECT
	"id",
	"starts_at",
	NULL,
	0,
	"updated_at",
	"updated_at"
FROM "public_discussion_consultations"
WHERE "archived_at" IS NULL;--> statement-breakpoint
INSERT INTO "survey_lifecycle_intents" (
	"survey_id",
	"boundary",
	"due_at",
	"processed_at",
	"revision",
	"created_at",
	"updated_at"
)
SELECT
	"id",
	"boundary",
	CASE "boundary"
		WHEN 'start'::"survey_lifecycle_boundary" THEN "starts_at"
		ELSE "ends_at"
	END,
	NULL,
	0,
	"updated_at",
	"updated_at"
FROM "surveys"
CROSS JOIN (
	VALUES
		('start'::"survey_lifecycle_boundary"),
		('finish'::"survey_lifecycle_boundary")
) AS "boundaries"("boundary")
WHERE "lifecycle" IN ('scheduled', 'active')
	AND "starts_at" IS NOT NULL
	AND "ends_at" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "public_discussion_act_lifecycle_intents_due_index" ON "public_discussion_act_lifecycle_intents" USING btree ("due_at","act_id","boundary") WHERE "public_discussion_act_lifecycle_intents"."processed_at" is null;--> statement-breakpoint
CREATE INDEX "public_discussion_consultation_lifecycle_intents_due_index" ON "public_discussion_consultation_lifecycle_intents" USING btree ("due_at","consultation_id") WHERE "public_discussion_consultation_lifecycle_intents"."processed_at" is null;--> statement-breakpoint
CREATE INDEX "survey_lifecycle_intents_due_index" ON "survey_lifecycle_intents" USING btree ("due_at","survey_id","boundary") WHERE "survey_lifecycle_intents"."processed_at" is null;
