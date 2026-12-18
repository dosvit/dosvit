CREATE TYPE "public"."job_application_source" AS ENUM('citizen', 'admin');--> statement-breakpoint
CREATE TYPE "public"."job_application_status" AS ENUM('new', 'in-work', 'rejected', 'participation', 'winner');--> statement-breakpoint
CREATE TYPE "public"."job_appointment_type" AS ENUM('fixed-term', 'indefinite');--> statement-breakpoint
CREATE TYPE "public"."job_civil_service_category" AS ENUM('a', 'b', 'c', 'other');--> statement-breakpoint
CREATE TYPE "public"."job_employment_type" AS ENUM('full-time', 'part-time', 'internship', 'remote', 'project');--> statement-breakpoint
CREATE TYPE "public"."job_organization_kind" AS ENUM('community-structure-unit', 'enterprise');--> statement-breakpoint
CREATE TYPE "public"."job_outbox_kind" AS ENUM('application-notification', 'stale-vacancy-reminder');--> statement-breakpoint
CREATE TYPE "public"."job_reminder_state" AS ENUM('pending', 'delivered', 'failed');--> statement-breakpoint
CREATE TYPE "public"."job_requirement_kind" AS ENUM('additional-requirement', 'responsibility', 'required-document');--> statement-breakpoint
CREATE TYPE "public"."job_resume_kind" AS ENUM('text', 'file');--> statement-breakpoint
CREATE TYPE "public"."job_vacancy_state" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TABLE "job_application_resume_files" (
	"id" uuid PRIMARY KEY NOT NULL,
	"application_id" uuid NOT NULL,
	"object_id" uuid NOT NULL,
	"original_name" varchar(1024) NOT NULL,
	"media_type" varchar(255) NOT NULL,
	"byte_size" integer NOT NULL,
	CONSTRAINT "job_application_resume_files_snapshot_check" CHECK (length(btrim("job_application_resume_files"."original_name")) between 1 and 1024
        and "job_application_resume_files"."media_type" = 'application/pdf'
        and "job_application_resume_files"."byte_size" between 1 and 10485760)
);
--> statement-breakpoint
CREATE TABLE "job_applications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"legacy_id" varchar(500),
	"vacancy_id" uuid NOT NULL,
	"applicant_actor_id" uuid NOT NULL,
	"applicant_snapshot_json" jsonb NOT NULL,
	"submitted_by_actor_id" uuid NOT NULL,
	"source" "job_application_source" NOT NULL,
	"status" "job_application_status" NOT NULL,
	"resume_kind" "job_resume_kind" NOT NULL,
	"resume_document_json" jsonb,
	"resume_html" text,
	"resume_text" text,
	"accompanying_text" text,
	"internal_notes_json" jsonb NOT NULL,
	"internal_notes_html" text NOT NULL,
	"anonymized_at" timestamp with time zone,
	"revision" integer NOT NULL,
	"submitted_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "job_applications_snapshot_check" CHECK (jsonb_typeof("job_applications"."applicant_snapshot_json") = 'object'
        and ("job_applications"."applicant_snapshot_json"->>'actorId')::uuid = "job_applications"."applicant_actor_id"),
	CONSTRAINT "job_applications_source_actor_check" CHECK ("job_applications"."source" <> 'citizen' or "job_applications"."submitted_by_actor_id" = "job_applications"."applicant_actor_id"),
	CONSTRAINT "job_applications_resume_check" CHECK ((
        "job_applications"."resume_kind" = 'text'
        and "job_applications"."resume_document_json" is not null
        and jsonb_typeof("job_applications"."resume_document_json") = 'object'
        and "job_applications"."resume_html" is not null
        and "job_applications"."resume_text" is not null
        and length("job_applications"."resume_text") > 0
        and octet_length("job_applications"."resume_html") <= 1000000
        and octet_length("job_applications"."resume_text") <= 1000000
      ) or (
        "job_applications"."resume_kind" = 'file'
        and "job_applications"."resume_document_json" is null
        and "job_applications"."resume_html" is null
        and "job_applications"."resume_text" is null
      )),
	CONSTRAINT "job_applications_internal_notes_check" CHECK (jsonb_typeof("job_applications"."internal_notes_json") = 'object'
        and octet_length("job_applications"."internal_notes_html") <= 1000000),
	CONSTRAINT "job_applications_revision_check" CHECK ("job_applications"."revision" >= 0),
	CONSTRAINT "job_applications_timestamp_check" CHECK ("job_applications"."updated_at" >= "job_applications"."submitted_at"
        and ("job_applications"."anonymized_at" is null or "job_applications"."anonymized_at" >= "job_applications"."submitted_at"))
);
--> statement-breakpoint
CREATE TABLE "job_categories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" varchar(200) NOT NULL,
	"color" varchar(7) NOT NULL,
	"is_active" boolean NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "job_categories_name_check" CHECK (length(btrim("job_categories"."name")) between 1 and 200 and "job_categories"."name" = btrim("job_categories"."name")),
	CONSTRAINT "job_categories_color_check" CHECK ("job_categories"."color" ~ '^#[0-9a-f]{6}$'),
	CONSTRAINT "job_categories_revision_check" CHECK ("job_categories"."revision" >= 0),
	CONSTRAINT "job_categories_timestamp_check" CHECK ("job_categories"."updated_at" >= "job_categories"."created_at")
);
--> statement-breakpoint
CREATE TABLE "job_outbox_intents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" "job_outbox_kind" NOT NULL,
	"aggregate_id" uuid NOT NULL,
	"idempotency_key" varchar(1000) NOT NULL,
	"template_key" varchar(200) NOT NULL,
	"available_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "job_outbox_intents_key_check" CHECK (length(btrim("job_outbox_intents"."idempotency_key")) between 1 and 1000
        and length(btrim("job_outbox_intents"."template_key")) between 1 and 200),
	CONSTRAINT "job_outbox_intents_timestamp_check" CHECK ("job_outbox_intents"."available_at" >= "job_outbox_intents"."created_at")
);
--> statement-breakpoint
CREATE TABLE "job_reminders" (
	"id" uuid PRIMARY KEY NOT NULL,
	"vacancy_id" uuid NOT NULL,
	"policy_version" varchar(100) NOT NULL,
	"idempotency_key" varchar(1000) NOT NULL,
	"state" "job_reminder_state" NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"delivered_at" timestamp with time zone,
	CONSTRAINT "job_reminders_policy_check" CHECK (length(btrim("job_reminders"."policy_version")) between 1 and 100),
	CONSTRAINT "job_reminders_state_check" CHECK ((
        "job_reminders"."state" = 'pending' and "job_reminders"."delivered_at" is null
      ) or (
        "job_reminders"."state" = 'failed' and "job_reminders"."delivered_at" is null
      ) or (
        "job_reminders"."state" = 'delivered' and "job_reminders"."delivered_at" is not null
      )),
	CONSTRAINT "job_reminders_timestamp_check" CHECK ("job_reminders"."delivered_at" is null or "job_reminders"."delivered_at" >= "job_reminders"."due_at")
);
--> statement-breakpoint
CREATE TABLE "job_settings" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"address_mode" varchar(20) NOT NULL,
	"address_fields_json" jsonb NOT NULL,
	"require_birth_date" boolean NOT NULL,
	"require_phone" boolean NOT NULL,
	"require_email" boolean NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "job_settings_singleton_check" CHECK ("job_settings"."singleton" = true),
	CONSTRAINT "job_settings_address_mode_check" CHECK ("job_settings"."address_mode" in ('registration', 'living', 'either', 'both', 'none')),
	CONSTRAINT "job_settings_address_fields_check" CHECK (jsonb_typeof("job_settings"."address_fields_json") = 'object'),
	CONSTRAINT "job_settings_revision_check" CHECK ("job_settings"."revision" >= 0),
	CONSTRAINT "job_settings_timestamp_check" CHECK ("job_settings"."updated_at" >= "job_settings"."created_at")
);
--> statement-breakpoint
CREATE TABLE "job_vacancies" (
	"id" uuid PRIMARY KEY NOT NULL,
	"legacy_id" varchar(500),
	"title" varchar(300) NOT NULL,
	"state" "job_vacancy_state" NOT NULL,
	"category_id" uuid NOT NULL,
	"owner_kind" "job_organization_kind" NOT NULL,
	"owner_community_unit_id" uuid,
	"owner_enterprise_id" uuid,
	"contact_kind" "job_organization_kind",
	"contact_community_unit_id" uuid,
	"contact_enterprise_id" uuid,
	"territorial_unit_id" uuid,
	"education" varchar(300),
	"experience_json" jsonb NOT NULL,
	"experience_html" text NOT NULL,
	"experience_text" text NOT NULL,
	"language_proficiency" varchar(300),
	"appointment_type" "job_appointment_type" NOT NULL,
	"appointment_note" varchar(200),
	"legislation_knowledge_json" jsonb NOT NULL,
	"legislation_knowledge_html" text NOT NULL,
	"legislation_knowledge_text" text NOT NULL,
	"employment_type" "job_employment_type" NOT NULL,
	"civil_service_category" "job_civil_service_category" NOT NULL,
	"salary_amount" bigint NOT NULL,
	"salary_note" varchar(300),
	"applications_close_at" timestamp with time zone,
	"competition_at" timestamp with time zone,
	"competition_address_json" jsonb,
	"revision" integer NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "job_vacancies_title_check" CHECK (length(btrim("job_vacancies"."title")) between 1 and 300 and "job_vacancies"."title" = btrim("job_vacancies"."title")),
	CONSTRAINT "job_vacancies_owner_check" CHECK ((
        "job_vacancies"."owner_kind" = 'community-structure-unit'
        and "job_vacancies"."owner_community_unit_id" is not null
        and "job_vacancies"."owner_enterprise_id" is null
      ) or (
        "job_vacancies"."owner_kind" = 'enterprise'
        and "job_vacancies"."owner_community_unit_id" is null
        and "job_vacancies"."owner_enterprise_id" is not null
      )),
	CONSTRAINT "job_vacancies_contact_check" CHECK ((
        "job_vacancies"."contact_kind" is null
        and "job_vacancies"."contact_community_unit_id" is null
        and "job_vacancies"."contact_enterprise_id" is null
      ) or (
        "job_vacancies"."contact_kind" = 'community-structure-unit'
        and "job_vacancies"."contact_community_unit_id" is not null
        and "job_vacancies"."contact_enterprise_id" is null
      ) or (
        "job_vacancies"."contact_kind" = 'enterprise'
        and "job_vacancies"."contact_community_unit_id" is null
        and "job_vacancies"."contact_enterprise_id" is not null
      )),
	CONSTRAINT "job_vacancies_rich_text_check" CHECK (jsonb_typeof("job_vacancies"."experience_json") = 'object'
        and jsonb_typeof("job_vacancies"."legislation_knowledge_json") = 'object'
        and octet_length("job_vacancies"."experience_html") <= 1000000
        and octet_length("job_vacancies"."experience_text") <= 1000000
        and octet_length("job_vacancies"."legislation_knowledge_html") <= 1000000
        and octet_length("job_vacancies"."legislation_knowledge_text") <= 1000000),
	CONSTRAINT "job_vacancies_salary_check" CHECK ("job_vacancies"."salary_amount" > 0),
	CONSTRAINT "job_vacancies_competition_dates_check" CHECK ("job_vacancies"."applications_close_at" is null
        or "job_vacancies"."competition_at" is null
        or "job_vacancies"."competition_at" >= "job_vacancies"."applications_close_at"),
	CONSTRAINT "job_vacancies_competition_address_check" CHECK ("job_vacancies"."competition_address_json" is null or jsonb_typeof("job_vacancies"."competition_address_json") = 'object'),
	CONSTRAINT "job_vacancies_revision_check" CHECK ("job_vacancies"."revision" >= 0),
	CONSTRAINT "job_vacancies_archive_check" CHECK (("job_vacancies"."state" = 'archived') = ("job_vacancies"."archived_at" is not null)),
	CONSTRAINT "job_vacancies_timestamp_check" CHECK ("job_vacancies"."updated_at" >= "job_vacancies"."created_at"
        and ("job_vacancies"."archived_at" is null or "job_vacancies"."archived_at" >= "job_vacancies"."created_at"))
);
--> statement-breakpoint
CREATE TABLE "job_vacancy_competition_results" (
	"id" uuid PRIMARY KEY NOT NULL,
	"vacancy_id" uuid NOT NULL,
	"object_id" uuid NOT NULL,
	"original_name" varchar(1024) NOT NULL,
	"media_type" varchar(255) NOT NULL,
	"byte_size" integer NOT NULL,
	CONSTRAINT "job_vacancy_competition_results_snapshot_check" CHECK (length(btrim("job_vacancy_competition_results"."original_name")) between 1 and 1024
        and "job_vacancy_competition_results"."media_type" = 'application/pdf'
        and "job_vacancy_competition_results"."byte_size" between 1 and 10485760)
);
--> statement-breakpoint
CREATE TABLE "job_vacancy_requirements" (
	"id" uuid PRIMARY KEY NOT NULL,
	"vacancy_id" uuid NOT NULL,
	"kind" "job_requirement_kind" NOT NULL,
	"text" varchar(500) NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "job_vacancy_requirements_text_check" CHECK (length(btrim("job_vacancy_requirements"."text")) between 1 and 500 and "job_vacancy_requirements"."text" = btrim("job_vacancy_requirements"."text")),
	CONSTRAINT "job_vacancy_requirements_position_check" CHECK ("job_vacancy_requirements"."position" between 0 and 1000000)
);
--> statement-breakpoint
ALTER TABLE "job_application_resume_files" ADD CONSTRAINT "job_application_resume_files_application_id_job_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."job_applications"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "job_application_resume_files" ADD CONSTRAINT "job_application_resume_files_object_id_stored_objects_id_fk" FOREIGN KEY ("object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "job_applications" ADD CONSTRAINT "job_applications_vacancy_id_job_vacancies_id_fk" FOREIGN KEY ("vacancy_id") REFERENCES "public"."job_vacancies"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "job_reminders" ADD CONSTRAINT "job_reminders_vacancy_id_job_vacancies_id_fk" FOREIGN KEY ("vacancy_id") REFERENCES "public"."job_vacancies"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "job_vacancies" ADD CONSTRAINT "job_vacancies_category_id_job_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."job_categories"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "job_vacancies" ADD CONSTRAINT "job_vacancies_owner_community_unit_id_community_structure_units_id_fk" FOREIGN KEY ("owner_community_unit_id") REFERENCES "public"."community_structure_units"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "job_vacancies" ADD CONSTRAINT "job_vacancies_owner_enterprise_id_enterprises_id_fk" FOREIGN KEY ("owner_enterprise_id") REFERENCES "public"."enterprises"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "job_vacancies" ADD CONSTRAINT "job_vacancies_contact_community_unit_id_community_structure_units_id_fk" FOREIGN KEY ("contact_community_unit_id") REFERENCES "public"."community_structure_units"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "job_vacancies" ADD CONSTRAINT "job_vacancies_contact_enterprise_id_enterprises_id_fk" FOREIGN KEY ("contact_enterprise_id") REFERENCES "public"."enterprises"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "job_vacancy_competition_results" ADD CONSTRAINT "job_vacancy_competition_results_vacancy_id_job_vacancies_id_fk" FOREIGN KEY ("vacancy_id") REFERENCES "public"."job_vacancies"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "job_vacancy_competition_results" ADD CONSTRAINT "job_vacancy_competition_results_object_id_stored_objects_id_fk" FOREIGN KEY ("object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "job_vacancy_requirements" ADD CONSTRAINT "job_vacancy_requirements_vacancy_id_job_vacancies_id_fk" FOREIGN KEY ("vacancy_id") REFERENCES "public"."job_vacancies"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "job_application_resume_files_application_unique" ON "job_application_resume_files" USING btree ("application_id");--> statement-breakpoint
CREATE UNIQUE INDEX "job_application_resume_files_object_unique" ON "job_application_resume_files" USING btree ("object_id");--> statement-breakpoint
CREATE UNIQUE INDEX "job_applications_legacy_id_unique" ON "job_applications" USING btree ("legacy_id") WHERE "job_applications"."legacy_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "job_applications_vacancy_applicant_unique" ON "job_applications" USING btree ("vacancy_id","applicant_actor_id");--> statement-breakpoint
CREATE INDEX "job_applications_applicant_index" ON "job_applications" USING btree ("applicant_actor_id","submitted_at","id");--> statement-breakpoint
CREATE INDEX "job_applications_admin_index" ON "job_applications" USING btree ("status","updated_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "job_categories_active_name_unique" ON "job_categories" USING btree (lower(btrim("name"))) WHERE "job_categories"."is_active";--> statement-breakpoint
CREATE INDEX "job_categories_active_name_index" ON "job_categories" USING btree ("is_active","name","id");--> statement-breakpoint
CREATE UNIQUE INDEX "job_outbox_intents_idempotency_unique" ON "job_outbox_intents" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "job_outbox_intents_delivery_index" ON "job_outbox_intents" USING btree ("available_at","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "job_reminders_idempotency_unique" ON "job_reminders" USING btree ("idempotency_key");--> statement-breakpoint
CREATE INDEX "job_reminders_queue_index" ON "job_reminders" USING btree ("state","due_at","id");--> statement-breakpoint
CREATE INDEX "job_reminders_vacancy_index" ON "job_reminders" USING btree ("vacancy_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "job_vacancies_legacy_id_unique" ON "job_vacancies" USING btree ("legacy_id") WHERE "job_vacancies"."legacy_id" is not null;--> statement-breakpoint
CREATE INDEX "job_vacancies_public_index" ON "job_vacancies" USING btree ("state","applications_close_at","id");--> statement-breakpoint
CREATE INDEX "job_vacancies_admin_index" ON "job_vacancies" USING btree ("state","updated_at","id");--> statement-breakpoint
CREATE INDEX "job_vacancies_category_index" ON "job_vacancies" USING btree ("category_id","state","id");--> statement-breakpoint
CREATE INDEX "job_vacancies_territorial_unit_index" ON "job_vacancies" USING btree ("territorial_unit_id","state","id");--> statement-breakpoint
CREATE UNIQUE INDEX "job_vacancy_competition_results_vacancy_unique" ON "job_vacancy_competition_results" USING btree ("vacancy_id");--> statement-breakpoint
CREATE UNIQUE INDEX "job_vacancy_competition_results_object_unique" ON "job_vacancy_competition_results" USING btree ("object_id");--> statement-breakpoint
CREATE UNIQUE INDEX "job_vacancy_requirements_kind_position_unique" ON "job_vacancy_requirements" USING btree ("vacancy_id","kind","position");--> statement-breakpoint
CREATE INDEX "job_vacancy_requirements_order_index" ON "job_vacancy_requirements" USING btree ("vacancy_id","kind","position","id");