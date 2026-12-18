CREATE TYPE "public"."survey_age_band" AS ENUM('UP_TO_18', '19_TO_25', '26_TO_40', '41_TO_60', 'OVER_60', 'UNDISCLOSED');--> statement-breakpoint
CREATE TYPE "public"."survey_comment_moderation" AS ENUM('visible', 'hidden');--> statement-breakpoint
CREATE TYPE "public"."survey_comment_reaction" AS ENUM('like', 'dislike');--> statement-breakpoint
CREATE TYPE "public"."survey_gender_response" AS ENUM('FEMALE', 'MALE', 'OTHER', 'UNDISCLOSED');--> statement-breakpoint
CREATE TYPE "public"."survey_lifecycle" AS ENUM('draft', 'scheduled', 'active', 'finished', 'archived');--> statement-breakpoint
CREATE TYPE "public"."survey_question_type" AS ENUM('single', 'multiple', 'text');--> statement-breakpoint
CREATE TYPE "public"."survey_visibility" AS ENUM('public', 'hidden');--> statement-breakpoint
CREATE TABLE "survey_answer_variants" (
	"answer_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	CONSTRAINT "survey_answer_variants_primary" PRIMARY KEY("answer_id","variant_id")
);
--> statement-breakpoint
CREATE TABLE "survey_answers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"survey_id" uuid NOT NULL,
	"submission_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"type" "survey_question_type" NOT NULL,
	"text" text,
	CONSTRAINT "survey_answers_question_identity_unique" UNIQUE("id","question_id"),
	CONSTRAINT "survey_answers_text_shape_check" CHECK ((
        ("survey_answers"."type" = 'text' and "survey_answers"."text" is not null and length(btrim("survey_answers"."text")) > 0 and octet_length("survey_answers"."text") <= 20000)
        or
        ("survey_answers"."type" <> 'text' and "survey_answers"."text" is null)
      ))
);
--> statement-breakpoint
CREATE TABLE "survey_attachments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"survey_id" uuid NOT NULL,
	"object_id" uuid NOT NULL,
	"title" varchar(300),
	"position" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "survey_attachments_position_check" CHECK ("survey_attachments"."position" >= 0),
	CONSTRAINT "survey_attachments_title_check" CHECK ("survey_attachments"."title" is null or (length(btrim("survey_attachments"."title")) > 0 and "survey_attachments"."title" = btrim("survey_attachments"."title")))
);
--> statement-breakpoint
CREATE TABLE "survey_categories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" varchar(160) NOT NULL,
	"name" varchar(200) NOT NULL,
	"color" varchar(7),
	"is_active" boolean NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "survey_categories_slug_check" CHECK ("survey_categories"."slug" = lower(btrim("survey_categories"."slug")) and "survey_categories"."slug" ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'),
	CONSTRAINT "survey_categories_name_check" CHECK (length(btrim("survey_categories"."name")) > 0 and "survey_categories"."name" = btrim("survey_categories"."name")),
	CONSTRAINT "survey_categories_color_check" CHECK ("survey_categories"."color" is null or "survey_categories"."color" ~ '^#[0-9a-f]{6}$'),
	CONSTRAINT "survey_categories_revision_check" CHECK ("survey_categories"."revision" >= 0),
	CONSTRAINT "survey_categories_archive_state_check" CHECK ((
        ("survey_categories"."is_active" and "survey_categories"."archived_at" is null)
        or
        (not "survey_categories"."is_active" and "survey_categories"."archived_at" is not null)
      ))
);
--> statement-breakpoint
CREATE TABLE "survey_comment_reactions" (
	"comment_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"actor_display_name" varchar(300) NOT NULL,
	"reaction" "survey_comment_reaction" NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "survey_comment_reactions_primary" PRIMARY KEY("comment_id","actor_id"),
	CONSTRAINT "survey_comment_reactions_actor_name_check" CHECK (length(btrim("survey_comment_reactions"."actor_display_name")) between 1 and 300 and "survey_comment_reactions"."actor_display_name" = btrim("survey_comment_reactions"."actor_display_name"))
);
--> statement-breakpoint
CREATE TABLE "survey_comments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"survey_id" uuid NOT NULL,
	"parent_id" uuid,
	"actor_id" uuid NOT NULL,
	"actor_display_name" varchar(300) NOT NULL,
	"message" varchar(5000) NOT NULL,
	"moderation" "survey_comment_moderation" NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "survey_comments_survey_identity_unique" UNIQUE("survey_id","id"),
	CONSTRAINT "survey_comments_message_check" CHECK (length(btrim("survey_comments"."message")) > 0 and "survey_comments"."message" = btrim("survey_comments"."message")),
	CONSTRAINT "survey_comments_revision_check" CHECK ("survey_comments"."revision" >= 0),
	CONSTRAINT "survey_comments_not_self_check" CHECK ("survey_comments"."parent_id" is null or "survey_comments"."parent_id" <> "survey_comments"."id")
);
--> statement-breakpoint
CREATE TABLE "survey_documents" (
	"survey_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	CONSTRAINT "survey_documents_primary" PRIMARY KEY("survey_id","document_id")
);
--> statement-breakpoint
CREATE TABLE "survey_questions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"survey_id" uuid NOT NULL,
	"type" "survey_question_type" NOT NULL,
	"title" varchar(500) NOT NULL,
	"position" integer NOT NULL,
	"minimum_selections" integer,
	"maximum_selections" integer,
	"maximum_length" integer,
	CONSTRAINT "survey_questions_survey_identity_unique" UNIQUE("survey_id","id"),
	CONSTRAINT "survey_questions_title_check" CHECK (length(btrim("survey_questions"."title")) > 0 and "survey_questions"."title" = btrim("survey_questions"."title")),
	CONSTRAINT "survey_questions_position_check" CHECK ("survey_questions"."position" >= 0),
	CONSTRAINT "survey_questions_policy_check" CHECK ((
        ("survey_questions"."type" = 'single' and "survey_questions"."minimum_selections" is null and "survey_questions"."maximum_selections" is null and "survey_questions"."maximum_length" is null)
        or
        ("survey_questions"."type" = 'multiple' and "survey_questions"."minimum_selections" is not null and "survey_questions"."maximum_selections" is not null and "survey_questions"."minimum_selections" >= 1 and "survey_questions"."maximum_selections" >= "survey_questions"."minimum_selections" and "survey_questions"."maximum_length" is null)
        or
        ("survey_questions"."type" = 'text' and "survey_questions"."minimum_selections" is null and "survey_questions"."maximum_selections" is null and "survey_questions"."maximum_length" is not null and "survey_questions"."maximum_length" between 1 and 5000)
      ))
);
--> statement-breakpoint
CREATE TABLE "survey_settings" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"about_json" jsonb NOT NULL,
	"about_html" text NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "survey_settings_singleton_check" CHECK ("survey_settings"."singleton" = true),
	CONSTRAINT "survey_settings_revision_check" CHECK ("survey_settings"."revision" >= 0),
	CONSTRAINT "survey_settings_about_object_check" CHECK (jsonb_typeof("survey_settings"."about_json") = 'object'),
	CONSTRAINT "survey_settings_html_size_check" CHECK (octet_length("survey_settings"."about_html") <= 1000000)
);
--> statement-breakpoint
CREATE TABLE "survey_submissions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"survey_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"actor_display_name" varchar(300) NOT NULL,
	"submitted_at" timestamp with time zone NOT NULL,
	"age_band" "survey_age_band",
	"gender" "survey_gender_response",
	"consent_version" varchar(100),
	"demographics_captured_at" timestamp with time zone,
	CONSTRAINT "survey_submissions_survey_identity_unique" UNIQUE("survey_id","id"),
	CONSTRAINT "survey_submissions_demographics_snapshot_check" CHECK ((
        "survey_submissions"."age_band" is null and "survey_submissions"."gender" is null and "survey_submissions"."consent_version" is null and "survey_submissions"."demographics_captured_at" is null
      ) or (
        "survey_submissions"."age_band" is not null and "survey_submissions"."gender" is not null and "survey_submissions"."consent_version" is not null and "survey_submissions"."demographics_captured_at" is not null
      )),
	CONSTRAINT "survey_submissions_actor_name_check" CHECK (length(btrim("survey_submissions"."actor_display_name")) between 1 and 300 and "survey_submissions"."actor_display_name" = btrim("survey_submissions"."actor_display_name"))
);
--> statement-breakpoint
CREATE TABLE "survey_variants" (
	"id" uuid PRIMARY KEY NOT NULL,
	"survey_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"title" varchar(300) NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "survey_variants_question_identity_unique" UNIQUE("question_id","id"),
	CONSTRAINT "survey_variants_title_check" CHECK (length(btrim("survey_variants"."title")) > 0 and "survey_variants"."title" = btrim("survey_variants"."title")),
	CONSTRAINT "survey_variants_position_check" CHECK ("survey_variants"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE "surveys" (
	"id" uuid PRIMARY KEY NOT NULL,
	"legacy_id" varchar(200),
	"title" varchar(100) NOT NULL,
	"description_json" jsonb NOT NULL,
	"description_html" text NOT NULL,
	"category_id" uuid NOT NULL,
	"lifecycle" "survey_lifecycle" NOT NULL,
	"visibility" "survey_visibility" NOT NULL,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"comments_enabled" boolean NOT NULL,
	"collects_demographics" boolean NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"manual_finish_reason" varchar(500),
	CONSTRAINT "surveys_title_check" CHECK (length(btrim("surveys"."title")) > 0 and "surveys"."title" = btrim("surveys"."title")),
	CONSTRAINT "surveys_description_object_check" CHECK (jsonb_typeof("surveys"."description_json") = 'object'),
	CONSTRAINT "surveys_description_html_size_check" CHECK (octet_length("surveys"."description_html") <= 1000000),
	CONSTRAINT "surveys_revision_check" CHECK ("surveys"."revision" >= 0),
	CONSTRAINT "surveys_schedule_check" CHECK ((
        ("surveys"."lifecycle" = 'draft' and "surveys"."starts_at" is null and "surveys"."ends_at" is null)
        or
        ("surveys"."lifecycle" <> 'draft' and "surveys"."starts_at" is not null and "surveys"."ends_at" is not null and "surveys"."ends_at" > "surveys"."starts_at")
      )),
	CONSTRAINT "surveys_archive_state_check" CHECK ((
        ("surveys"."lifecycle" = 'archived' and "surveys"."archived_at" is not null and "surveys"."visibility" = 'hidden')
        or
        ("surveys"."lifecycle" <> 'archived' and "surveys"."archived_at" is null)
      )),
	CONSTRAINT "surveys_finish_state_check" CHECK ("surveys"."lifecycle" in ('finished', 'archived') or ("surveys"."finished_at" is null and "surveys"."manual_finish_reason" is null))
);
--> statement-breakpoint
ALTER TABLE "survey_answer_variants" ADD CONSTRAINT "survey_answer_variants_answer_question_fk" FOREIGN KEY ("answer_id","question_id") REFERENCES "public"."survey_answers"("id","question_id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "survey_answer_variants" ADD CONSTRAINT "survey_answer_variants_variant_question_fk" FOREIGN KEY ("question_id","variant_id") REFERENCES "public"."survey_variants"("question_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "survey_answers" ADD CONSTRAINT "survey_answers_submission_ownership_fk" FOREIGN KEY ("survey_id","submission_id") REFERENCES "public"."survey_submissions"("survey_id","id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "survey_answers" ADD CONSTRAINT "survey_answers_question_ownership_fk" FOREIGN KEY ("survey_id","question_id") REFERENCES "public"."survey_questions"("survey_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "survey_attachments" ADD CONSTRAINT "survey_attachments_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "survey_attachments" ADD CONSTRAINT "survey_attachments_object_id_stored_objects_id_fk" FOREIGN KEY ("object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "survey_comment_reactions" ADD CONSTRAINT "survey_comment_reactions_comment_id_survey_comments_id_fk" FOREIGN KEY ("comment_id") REFERENCES "public"."survey_comments"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "survey_comments" ADD CONSTRAINT "survey_comments_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "survey_comments" ADD CONSTRAINT "survey_comments_parent_survey_fk" FOREIGN KEY ("survey_id","parent_id") REFERENCES "public"."survey_comments"("survey_id","id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "survey_documents" ADD CONSTRAINT "survey_documents_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "survey_documents" ADD CONSTRAINT "survey_documents_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "survey_questions" ADD CONSTRAINT "survey_questions_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "survey_submissions" ADD CONSTRAINT "survey_submissions_survey_id_surveys_id_fk" FOREIGN KEY ("survey_id") REFERENCES "public"."surveys"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "survey_variants" ADD CONSTRAINT "survey_variants_question_ownership_fk" FOREIGN KEY ("survey_id","question_id") REFERENCES "public"."survey_questions"("survey_id","id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "surveys" ADD CONSTRAINT "surveys_category_id_survey_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."survey_categories"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "survey_answers_submission_question_unique" ON "survey_answers" USING btree ("submission_id","question_id");--> statement-breakpoint
CREATE UNIQUE INDEX "survey_attachments_object_unique" ON "survey_attachments" USING btree ("survey_id","object_id");--> statement-breakpoint
CREATE UNIQUE INDEX "survey_attachments_position_unique" ON "survey_attachments" USING btree ("survey_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "survey_categories_slug_unique" ON "survey_categories" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "survey_categories_active_name_index" ON "survey_categories" USING btree ("is_active","name","id");--> statement-breakpoint
CREATE INDEX "survey_comment_reactions_kind_index" ON "survey_comment_reactions" USING btree ("comment_id","reaction","actor_id");--> statement-breakpoint
CREATE INDEX "survey_comments_public_index" ON "survey_comments" USING btree ("survey_id","moderation","created_at","id");--> statement-breakpoint
CREATE INDEX "survey_documents_document_index" ON "survey_documents" USING btree ("document_id","survey_id");--> statement-breakpoint
CREATE UNIQUE INDEX "survey_questions_position_unique" ON "survey_questions" USING btree ("survey_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "survey_submissions_actor_unique" ON "survey_submissions" USING btree ("survey_id","actor_id");--> statement-breakpoint
CREATE INDEX "survey_submissions_time_index" ON "survey_submissions" USING btree ("survey_id","submitted_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "survey_variants_position_unique" ON "survey_variants" USING btree ("question_id","position");--> statement-breakpoint
CREATE INDEX "surveys_public_lifecycle_index" ON "surveys" USING btree ("visibility","lifecycle","starts_at","ends_at","id");--> statement-breakpoint
CREATE INDEX "surveys_category_lifecycle_index" ON "surveys" USING btree ("category_id","lifecycle","starts_at","id");--> statement-breakpoint
CREATE INDEX "surveys_admin_updated_index" ON "surveys" USING btree ("lifecycle","updated_at","id");
