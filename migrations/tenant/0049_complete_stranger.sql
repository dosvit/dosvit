CREATE TYPE "public"."public_discussion_notification_intent_kind" AS ENUM('opened', 'closed', 'comment-reply');--> statement-breakpoint
CREATE TYPE "public"."survey_notification_intent_kind" AS ENUM('opened', 'finished', 'comment-reply');--> statement-breakpoint
CREATE TABLE "public_discussion_notification_intents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"source_key" varchar(128) NOT NULL,
	"kind" "public_discussion_notification_intent_kind" NOT NULL,
	"act_id" uuid NOT NULL,
	"comment_id" uuid,
	"recipient_actor_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"available_at" timestamp with time zone NOT NULL,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "public_discussion_notification_intents_source_key_check" CHECK ("public_discussion_notification_intents"."source_key" ~ '^[A-Za-z0-9][A-Za-z0-9:._-]*$'),
	CONSTRAINT "public_discussion_notification_intents_revision_check" CHECK ("public_discussion_notification_intents"."revision" >= 0),
	CONSTRAINT "public_discussion_notification_intents_shape_check" CHECK ((
        "public_discussion_notification_intents"."kind" = 'comment-reply' and "public_discussion_notification_intents"."comment_id" is not null
      ) or (
        "public_discussion_notification_intents"."kind" in ('opened', 'closed') and "public_discussion_notification_intents"."comment_id" is null
      )),
	CONSTRAINT "public_discussion_notification_intents_timestamps_check" CHECK ("public_discussion_notification_intents"."updated_at" >= "public_discussion_notification_intents"."created_at"
        and "public_discussion_notification_intents"."available_at" >= "public_discussion_notification_intents"."created_at"
        and ("public_discussion_notification_intents"."processed_at" is null or "public_discussion_notification_intents"."processed_at" >= "public_discussion_notification_intents"."created_at"))
);
--> statement-breakpoint
CREATE TABLE "survey_notification_intents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"source_key" varchar(128) NOT NULL,
	"kind" "survey_notification_intent_kind" NOT NULL,
	"survey_id" uuid NOT NULL,
	"comment_id" uuid,
	"recipient_actor_id" uuid NOT NULL,
	"revision" integer NOT NULL,
	"available_at" timestamp with time zone NOT NULL,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "survey_notification_intents_source_key_check" CHECK ("survey_notification_intents"."source_key" ~ '^[A-Za-z0-9][A-Za-z0-9:._-]*$'),
	CONSTRAINT "survey_notification_intents_revision_check" CHECK ("survey_notification_intents"."revision" >= 0),
	CONSTRAINT "survey_notification_intents_shape_check" CHECK ((
        "survey_notification_intents"."kind" = 'comment-reply' and "survey_notification_intents"."comment_id" is not null
      ) or (
        "survey_notification_intents"."kind" in ('opened', 'finished') and "survey_notification_intents"."comment_id" is null
      )),
	CONSTRAINT "survey_notification_intents_timestamps_check" CHECK ("survey_notification_intents"."updated_at" >= "survey_notification_intents"."created_at"
        and "survey_notification_intents"."available_at" >= "survey_notification_intents"."created_at"
        and ("survey_notification_intents"."processed_at" is null or "survey_notification_intents"."processed_at" >= "survey_notification_intents"."created_at"))
);
--> statement-breakpoint
ALTER TABLE "public_discussion_notification_intents" ADD CONSTRAINT "public_discussion_notification_intents_act_id_public_discussion_acts_id_fk" FOREIGN KEY ("act_id") REFERENCES "public"."public_discussion_acts"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "public_discussion_notification_intents" ADD CONSTRAINT "public_discussion_notification_intents_comment_id_public_discussion_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."public_discussion_comments"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "survey_notification_intents" ADD CONSTRAINT "survey_notification_intents_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "survey_notification_intents" ADD CONSTRAINT "survey_notification_intents_comment_id_survey_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."survey_comments"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "public_discussion_notification_intents_source_unique" ON "public_discussion_notification_intents" USING btree ("source_key");--> statement-breakpoint
CREATE INDEX "public_discussion_notification_intents_due_index" ON "public_discussion_notification_intents" USING btree ("available_at","id") WHERE "public_discussion_notification_intents"."processed_at" is null;--> statement-breakpoint
CREATE INDEX "public_discussion_notification_intents_actor_index" ON "public_discussion_notification_intents" USING btree ("recipient_actor_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "survey_notification_intents_source_unique" ON "survey_notification_intents" USING btree ("source_key");--> statement-breakpoint
CREATE INDEX "survey_notification_intents_due_index" ON "survey_notification_intents" USING btree ("available_at","id") WHERE "survey_notification_intents"."processed_at" is null;--> statement-breakpoint
CREATE INDEX "survey_notification_intents_actor_index" ON "survey_notification_intents" USING btree ("recipient_actor_id","created_at");