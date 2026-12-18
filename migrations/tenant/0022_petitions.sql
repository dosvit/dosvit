CREATE TYPE "public"."petition_file_role" AS ENUM('cover', 'gallery', 'document', 'response');--> statement-breakpoint
CREATE TYPE "public"."petition_lifecycle" AS ENUM('pending-moderation', 'collecting', 'insufficient-support', 'awaiting-response', 'answered', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."petition_notification_state" AS ENUM('pending', 'delivered', 'failed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."petition_outbox_kind" AS ENUM('notification', 'deadline-evaluation');--> statement-breakpoint
CREATE TYPE "public"."petition_reception_contact_kind" AS ENUM('phone', 'email');--> statement-breakpoint
CREATE TYPE "public"."petition_reception_day" AS ENUM('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday');--> statement-breakpoint
CREATE TYPE "public"."petition_responsible_kind" AS ENUM('community-structure-unit', 'enterprise');--> statement-breakpoint
CREATE TYPE "public"."petition_source" AS ENUM('citizen', 'admin');--> statement-breakpoint
CREATE TABLE "petition_categories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"code" varchar(100) NOT NULL,
	"label" varchar(200) NOT NULL,
	"color" varchar(7) NOT NULL,
	"is_active" boolean NOT NULL,
	"position" integer NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "petition_categories_code_check" CHECK ("petition_categories"."code" = lower(btrim("petition_categories"."code"))
        and "petition_categories"."code" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "petition_categories_label_check" CHECK (length(btrim("petition_categories"."label")) between 1 and 200
        and "petition_categories"."label" = btrim("petition_categories"."label")),
	CONSTRAINT "petition_categories_color_check" CHECK ("petition_categories"."color" ~ '^#[0-9a-f]{6}$'),
	CONSTRAINT "petition_categories_position_check" CHECK ("petition_categories"."position" between 0 and 1000000),
	CONSTRAINT "petition_categories_revision_check" CHECK ("petition_categories"."revision" >= 0),
	CONSTRAINT "petition_categories_timestamp_check" CHECK ("petition_categories"."updated_at" >= "petition_categories"."created_at")
);
--> statement-breakpoint
CREATE TABLE "petition_files" (
	"id" uuid PRIMARY KEY NOT NULL,
	"petition_id" uuid NOT NULL,
	"object_id" uuid NOT NULL,
	"role" "petition_file_role" NOT NULL,
	"title" varchar(300),
	"position" integer NOT NULL,
	"original_name" varchar(1024) NOT NULL,
	"media_type" varchar(255) NOT NULL,
	"byte_size" integer NOT NULL,
	CONSTRAINT "petition_files_position_check" CHECK ("petition_files"."position" between 0 and 1000000
        and ("petition_files"."role" <> 'cover' or "petition_files"."position" = 0)),
	CONSTRAINT "petition_files_media_check" CHECK ("petition_files"."media_type" ~* '^[a-z0-9!#$&^_.+-]+/[a-z0-9!#$&^_.+-]+$'
        and ("petition_files"."role" not in ('cover', 'gallery') or "petition_files"."media_type" like 'image/%')),
	CONSTRAINT "petition_files_snapshot_check" CHECK (length(btrim("petition_files"."original_name")) between 1 and 1024
        and "petition_files"."original_name" = btrim("petition_files"."original_name")
        and "petition_files"."byte_size" between 1 and 10485760
        and ("petition_files"."title" is null or (
          length(btrim("petition_files"."title")) between 1 and 300
          and "petition_files"."title" = btrim("petition_files"."title")
        )))
);
--> statement-breakpoint
CREATE TABLE "petition_help" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"content_json" jsonb NOT NULL,
	"content_html" text NOT NULL,
	"version" varchar(100) NOT NULL,
	"effective_at" timestamp with time zone NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "petition_help_singleton_check" CHECK ("petition_help"."singleton" = true),
	CONSTRAINT "petition_help_content_check" CHECK (jsonb_typeof("petition_help"."content_json") = 'object'
        and octet_length("petition_help"."content_html") <= 1000000
        and length(btrim("petition_help"."version")) between 1 and 100
        and "petition_help"."version" = btrim("petition_help"."version")),
	CONSTRAINT "petition_help_revision_check" CHECK ("petition_help"."revision" >= 0),
	CONSTRAINT "petition_help_timestamp_check" CHECK ("petition_help"."updated_at" >= "petition_help"."created_at")
);
--> statement-breakpoint
CREATE TABLE "petition_lifecycle_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"petition_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"from_lifecycle" "petition_lifecycle",
	"to_lifecycle" "petition_lifecycle" NOT NULL,
	"actor_snapshot" jsonb NOT NULL,
	"reason" varchar(1000),
	"imported" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "petition_lifecycle_events_position_check" CHECK ("petition_lifecycle_events"."position" between 0 and 1000000),
	CONSTRAINT "petition_lifecycle_events_snapshot_check" CHECK (jsonb_typeof("petition_lifecycle_events"."actor_snapshot") = 'object'
        and "petition_lifecycle_events"."actor_snapshot" ? 'actorId'
        and jsonb_typeof("petition_lifecycle_events"."actor_snapshot"->'actorId') = 'string'
        and (("petition_lifecycle_events"."position" = 0 and "petition_lifecycle_events"."from_lifecycle" is null)
          or ("petition_lifecycle_events"."position" > 0 and "petition_lifecycle_events"."from_lifecycle" is not null))),
	CONSTRAINT "petition_lifecycle_events_transition_check" CHECK ("petition_lifecycle_events"."from_lifecycle" is null or "petition_lifecycle_events"."from_lifecycle" <> "petition_lifecycle_events"."to_lifecycle"),
	CONSTRAINT "petition_lifecycle_events_reason_check" CHECK ("petition_lifecycle_events"."reason" is null or (
        length(btrim("petition_lifecycle_events"."reason")) between 1 and 1000
        and "petition_lifecycle_events"."reason" = btrim("petition_lifecycle_events"."reason")
      ))
);
--> statement-breakpoint
CREATE TABLE "petition_notification_deliveries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"petition_id" uuid NOT NULL,
	"template_key" varchar(200) NOT NULL,
	"state" "petition_notification_state" NOT NULL,
	"attempt_count" integer NOT NULL,
	"next_attempt_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"last_error_code" varchar(200),
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "petition_notification_deliveries_template_check" CHECK (length(btrim("petition_notification_deliveries"."template_key")) between 1 and 200
        and "petition_notification_deliveries"."template_key" = btrim("petition_notification_deliveries"."template_key")),
	CONSTRAINT "petition_notification_deliveries_attempt_check" CHECK ("petition_notification_deliveries"."attempt_count" >= 0),
	CONSTRAINT "petition_notification_deliveries_state_check" CHECK ((
        "petition_notification_deliveries"."state" = 'pending'
        and "petition_notification_deliveries"."next_attempt_at" is not null
        and "petition_notification_deliveries"."delivered_at" is null
        and "petition_notification_deliveries"."last_error_code" is null
      ) or (
        "petition_notification_deliveries"."state" = 'delivered'
        and "petition_notification_deliveries"."next_attempt_at" is null
        and "petition_notification_deliveries"."delivered_at" is not null
        and "petition_notification_deliveries"."last_error_code" is null
      ) or (
        "petition_notification_deliveries"."state" in ('failed', 'cancelled')
        and "petition_notification_deliveries"."next_attempt_at" is null
        and "petition_notification_deliveries"."delivered_at" is null
      )),
	CONSTRAINT "petition_notification_deliveries_timestamp_check" CHECK ("petition_notification_deliveries"."updated_at" >= "petition_notification_deliveries"."created_at"
        and ("petition_notification_deliveries"."next_attempt_at" is null or "petition_notification_deliveries"."next_attempt_at" >= "petition_notification_deliveries"."created_at")
        and ("petition_notification_deliveries"."delivered_at" is null or "petition_notification_deliveries"."delivered_at" >= "petition_notification_deliveries"."created_at")),
	CONSTRAINT "petition_notification_deliveries_error_check" CHECK ("petition_notification_deliveries"."last_error_code" is null or (
        length(btrim("petition_notification_deliveries"."last_error_code")) between 1 and 200
        and "petition_notification_deliveries"."last_error_code" = btrim("petition_notification_deliveries"."last_error_code")
      ))
);
--> statement-breakpoint
CREATE TABLE "petition_outbox_intents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"petition_id" uuid NOT NULL,
	"kind" "petition_outbox_kind" NOT NULL,
	"template_key" varchar(200) NOT NULL,
	"recipient_actor_id" uuid,
	"lifecycle_event_id" uuid,
	"available_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "petition_outbox_intents_template_check" CHECK (length(btrim("petition_outbox_intents"."template_key")) between 1 and 200
        and "petition_outbox_intents"."template_key" = btrim("petition_outbox_intents"."template_key")),
	CONSTRAINT "petition_outbox_intents_shape_check" CHECK (("petition_outbox_intents"."kind" = 'deadline-evaluation' and "petition_outbox_intents"."recipient_actor_id" is null and "petition_outbox_intents"."lifecycle_event_id" is not null)
        or "petition_outbox_intents"."kind" = 'notification'),
	CONSTRAINT "petition_outbox_intents_timestamp_check" CHECK ("petition_outbox_intents"."available_at" >= "petition_outbox_intents"."created_at")
);
--> statement-breakpoint
CREATE TABLE "petition_reception_contacts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"reception_point_id" uuid NOT NULL,
	"kind" "petition_reception_contact_kind" NOT NULL,
	"value" varchar(320) NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "petition_reception_contacts_value_check" CHECK (length(btrim("petition_reception_contacts"."value")) between 1 and 320
        and "petition_reception_contacts"."value" = btrim("petition_reception_contacts"."value")),
	CONSTRAINT "petition_reception_contacts_position_check" CHECK ("petition_reception_contacts"."position" between 0 and 1000000)
);
--> statement-breakpoint
CREATE TABLE "petition_reception_points" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" varchar(300) NOT NULL,
	"address_json" jsonb NOT NULL,
	"is_active" boolean NOT NULL,
	"position" integer NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "petition_reception_points_name_check" CHECK (length(btrim("petition_reception_points"."name")) between 1 and 300
        and "petition_reception_points"."name" = btrim("petition_reception_points"."name")),
	CONSTRAINT "petition_reception_points_address_check" CHECK (jsonb_typeof("petition_reception_points"."address_json") = 'object'
        and "petition_reception_points"."address_json" ? 'latitude'
        and "petition_reception_points"."address_json" ? 'longitude'
        and (
          ("petition_reception_points"."address_json"->'latitude' = 'null'::jsonb and "petition_reception_points"."address_json"->'longitude' = 'null'::jsonb)
          or (
            jsonb_typeof("petition_reception_points"."address_json"->'latitude') = 'number'
            and jsonb_typeof("petition_reception_points"."address_json"->'longitude') = 'number'
            and ("petition_reception_points"."address_json"->>'latitude')::numeric between -90 and 90
            and ("petition_reception_points"."address_json"->>'longitude')::numeric between -180 and 180
          )
        )),
	CONSTRAINT "petition_reception_points_position_check" CHECK ("petition_reception_points"."position" between 0 and 1000000),
	CONSTRAINT "petition_reception_points_revision_check" CHECK ("petition_reception_points"."revision" >= 0),
	CONSTRAINT "petition_reception_points_timestamp_check" CHECK ("petition_reception_points"."updated_at" >= "petition_reception_points"."created_at")
);
--> statement-breakpoint
CREATE TABLE "petition_reception_schedules" (
	"id" uuid PRIMARY KEY NOT NULL,
	"reception_point_id" uuid NOT NULL,
	"display_days" varchar(300) NOT NULL,
	"display_time" varchar(300) NOT NULL,
	"normalized_day" "petition_reception_day",
	"starts_at" varchar(5),
	"ends_at" varchar(5),
	"position" integer NOT NULL,
	CONSTRAINT "petition_reception_schedules_display_check" CHECK (length(btrim("petition_reception_schedules"."display_days")) between 1 and 300
        and "petition_reception_schedules"."display_days" = btrim("petition_reception_schedules"."display_days")
        and length(btrim("petition_reception_schedules"."display_time")) between 1 and 300
        and "petition_reception_schedules"."display_time" = btrim("petition_reception_schedules"."display_time")),
	CONSTRAINT "petition_reception_schedules_normalized_check" CHECK ((
        "petition_reception_schedules"."normalized_day" is null
        and "petition_reception_schedules"."starts_at" is null
        and "petition_reception_schedules"."ends_at" is null
      ) or (
        "petition_reception_schedules"."normalized_day" is not null
        and "petition_reception_schedules"."starts_at" ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'
        and "petition_reception_schedules"."ends_at" ~ '^(?:[01][0-9]|2[0-3]):[0-5][0-9]$'
        and "petition_reception_schedules"."ends_at" > "petition_reception_schedules"."starts_at"
      )),
	CONSTRAINT "petition_reception_schedules_position_check" CHECK ("petition_reception_schedules"."position" between 0 and 1000000)
);
--> statement-breakpoint
CREATE TABLE "petition_settings" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"required_signature_count" integer NOT NULL,
	"signature_duration_days" integer NOT NULL,
	"profile_requirements_json" jsonb NOT NULL,
	"consent_content_json" jsonb NOT NULL,
	"consent_content_html" text NOT NULL,
	"consent_version" varchar(100) NOT NULL,
	"consent_effective_at" timestamp with time zone NOT NULL,
	"moderation_reminder_hours" integer,
	"response_reminder_hours" integer,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "petition_settings_singleton_check" CHECK ("petition_settings"."singleton" = true),
	CONSTRAINT "petition_settings_threshold_check" CHECK ("petition_settings"."required_signature_count" between 1 and 2147483647
        and "petition_settings"."signature_duration_days" between 1 and 3650),
	CONSTRAINT "petition_settings_profile_check" CHECK (jsonb_typeof("petition_settings"."profile_requirements_json") = 'object'),
	CONSTRAINT "petition_settings_consent_check" CHECK (jsonb_typeof("petition_settings"."consent_content_json") = 'object'
        and octet_length("petition_settings"."consent_content_html") <= 1000000
        and length(btrim("petition_settings"."consent_version")) between 1 and 100
        and "petition_settings"."consent_version" = btrim("petition_settings"."consent_version")),
	CONSTRAINT "petition_settings_reminder_check" CHECK (("petition_settings"."moderation_reminder_hours" is null or "petition_settings"."moderation_reminder_hours" between 1 and 8760)
        and ("petition_settings"."response_reminder_hours" is null or "petition_settings"."response_reminder_hours" between 1 and 8760)),
	CONSTRAINT "petition_settings_revision_check" CHECK ("petition_settings"."revision" >= 0),
	CONSTRAINT "petition_settings_timestamp_check" CHECK ("petition_settings"."updated_at" >= "petition_settings"."created_at")
);
--> statement-breakpoint
CREATE TABLE "petition_settings_documents" (
	"settings_singleton" boolean NOT NULL,
	"document_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "petition_settings_documents_primary" PRIMARY KEY("settings_singleton","document_id"),
	CONSTRAINT "petition_settings_documents_singleton_check" CHECK ("petition_settings_documents"."settings_singleton" = true),
	CONSTRAINT "petition_settings_documents_position_check" CHECK ("petition_settings_documents"."position" between 0 and 1000000)
);
--> statement-breakpoint
CREATE TABLE "petition_settings_news" (
	"settings_singleton" boolean NOT NULL,
	"news_article_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "petition_settings_news_primary" PRIMARY KEY("settings_singleton","news_article_id"),
	CONSTRAINT "petition_settings_news_singleton_check" CHECK ("petition_settings_news"."settings_singleton" = true),
	CONSTRAINT "petition_settings_news_position_check" CHECK ("petition_settings_news"."position" between 0 and 1000000)
);
--> statement-breakpoint
CREATE TABLE "petition_state" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"number_sequence" integer NOT NULL,
	CONSTRAINT "petition_state_singleton_check" CHECK ("petition_state"."singleton" = true),
	CONSTRAINT "petition_state_number_sequence_check" CHECK ("petition_state"."number_sequence" >= 0)
);
--> statement-breakpoint
CREATE TABLE "petition_votes" (
	"petition_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"actor_snapshot" jsonb NOT NULL,
	"signed_at" timestamp with time zone NOT NULL,
	"consent_version" varchar(100),
	"imported" boolean NOT NULL,
	CONSTRAINT "petition_votes_primary" PRIMARY KEY("petition_id","actor_id"),
	CONSTRAINT "petition_votes_snapshot_check" CHECK (jsonb_typeof("petition_votes"."actor_snapshot") = 'object'
        and "petition_votes"."actor_snapshot" ? 'actorId'
        and jsonb_typeof("petition_votes"."actor_snapshot"->'actorId') = 'string'
        and "petition_votes"."actor_snapshot"->>'actorId' = "petition_votes"."actor_id"::text),
	CONSTRAINT "petition_votes_consent_check" CHECK (("petition_votes"."imported" and ("petition_votes"."consent_version" is null or length(btrim("petition_votes"."consent_version")) > 0))
        or (not "petition_votes"."imported" and length(btrim("petition_votes"."consent_version")) between 1 and 100))
);
--> statement-breakpoint
CREATE TABLE "petitions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"number" integer NOT NULL,
	"source" "petition_source" NOT NULL,
	"lifecycle" "petition_lifecycle" NOT NULL,
	"category_id" uuid NOT NULL,
	"title" varchar(300) NOT NULL,
	"author_actor_id" uuid NOT NULL,
	"author_display_name" varchar(300) NOT NULL,
	"author_email" varchar(320),
	"author_phone" varchar(100),
	"submitted_by_actor_id" uuid NOT NULL,
	"submitted_by_display_name" varchar(300) NOT NULL,
	"submitted_by_email" varchar(320),
	"submitted_by_phone" varchar(100),
	"body_json" jsonb NOT NULL,
	"body_html" text NOT NULL,
	"body_text" text NOT NULL,
	"response_json" jsonb,
	"response_html" text,
	"response_text" text,
	"responsible_kind" "petition_responsible_kind",
	"responsible_reference_id" uuid,
	"responsible_community_unit_id" uuid,
	"responsible_enterprise_id" uuid,
	"responsible_title" varchar(500),
	"responsible_public_path" varchar(500),
	"responsible_is_historical" boolean,
	"required_signature_count" integer NOT NULL,
	"signature_duration_days" integer NOT NULL,
	"published_at" timestamp with time zone,
	"signature_deadline_at" timestamp with time zone,
	"answered_at" timestamp with time zone,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "petitions_number_check" CHECK ("petitions"."number" > 0),
	CONSTRAINT "petitions_title_check" CHECK (length(btrim("petitions"."title")) between 1 and 300
        and "petitions"."title" = btrim("petitions"."title")),
	CONSTRAINT "petitions_actor_snapshot_check" CHECK (length(btrim("petitions"."author_display_name")) between 1 and 300
        and "petitions"."author_display_name" = btrim("petitions"."author_display_name")
        and length(btrim("petitions"."submitted_by_display_name")) between 1 and 300
        and "petitions"."submitted_by_display_name" = btrim("petitions"."submitted_by_display_name")
        and ("petitions"."author_email" is null or "petitions"."author_email" = btrim("petitions"."author_email"))
        and ("petitions"."author_phone" is null or "petitions"."author_phone" = btrim("petitions"."author_phone"))
        and ("petitions"."submitted_by_email" is null or "petitions"."submitted_by_email" = btrim("petitions"."submitted_by_email"))
        and ("petitions"."submitted_by_phone" is null or "petitions"."submitted_by_phone" = btrim("petitions"."submitted_by_phone"))),
	CONSTRAINT "petitions_source_actor_check" CHECK ("petitions"."source" <> 'citizen' or (
        "petitions"."author_actor_id" = "petitions"."submitted_by_actor_id"
        and "petitions"."author_display_name" = "petitions"."submitted_by_display_name"
        and "petitions"."author_email" is not distinct from "petitions"."submitted_by_email"
        and "petitions"."author_phone" is not distinct from "petitions"."submitted_by_phone"
      )),
	CONSTRAINT "petitions_body_check" CHECK (jsonb_typeof("petitions"."body_json") = 'object'
        and length(btrim("petitions"."body_text")) > 0
        and octet_length("petitions"."body_html") <= 1000000),
	CONSTRAINT "petitions_response_check" CHECK ((
        "petitions"."response_json" is null
        and "petitions"."response_html" is null
        and "petitions"."response_text" is null
      ) or (
        jsonb_typeof("petitions"."response_json") = 'object'
        and "petitions"."response_html" is not null
        and octet_length("petitions"."response_html") <= 1000000
        and "petitions"."response_text" is not null
      )),
	CONSTRAINT "petitions_responsible_check" CHECK ((
        "petitions"."responsible_kind" is null
        and "petitions"."responsible_reference_id" is null
        and "petitions"."responsible_community_unit_id" is null
        and "petitions"."responsible_enterprise_id" is null
        and "petitions"."responsible_title" is null
        and "petitions"."responsible_public_path" is null
        and "petitions"."responsible_is_historical" is null
      ) or (
        "petitions"."responsible_kind" = 'community-structure-unit'
        and "petitions"."responsible_reference_id" is not null
        and "petitions"."responsible_title" is not null
        and "petitions"."responsible_is_historical" is not null
        and "petitions"."responsible_enterprise_id" is null
        and (
          (not "petitions"."responsible_is_historical" and "petitions"."responsible_community_unit_id" = "petitions"."responsible_reference_id")
          or ("petitions"."responsible_is_historical" and "petitions"."responsible_community_unit_id" is null)
        )
      ) or (
        "petitions"."responsible_kind" = 'enterprise'
        and "petitions"."responsible_reference_id" is not null
        and "petitions"."responsible_title" is not null
        and "petitions"."responsible_is_historical" is not null
        and "petitions"."responsible_community_unit_id" is null
        and (
          (not "petitions"."responsible_is_historical" and "petitions"."responsible_enterprise_id" = "petitions"."responsible_reference_id")
          or ("petitions"."responsible_is_historical" and "petitions"."responsible_enterprise_id" is null)
        )
      )),
	CONSTRAINT "petitions_responsible_snapshot_check" CHECK ("petitions"."responsible_title" is null or (
        length(btrim("petitions"."responsible_title")) between 1 and 500
        and "petitions"."responsible_title" = btrim("petitions"."responsible_title")
        and ("petitions"."responsible_public_path" is null or left("petitions"."responsible_public_path", 1) = '/')
      )),
	CONSTRAINT "petitions_threshold_check" CHECK ("petitions"."required_signature_count" > 0
        and "petitions"."signature_duration_days" between 1 and 3650),
	CONSTRAINT "petitions_lifecycle_timeline_check" CHECK ((
        "petitions"."lifecycle" in ('pending-moderation', 'rejected')
        and "petitions"."published_at" is null
        and "petitions"."signature_deadline_at" is null
      ) or (
        "petitions"."lifecycle" in ('collecting', 'insufficient-support', 'awaiting-response', 'answered')
        and "petitions"."published_at" is not null
        and "petitions"."signature_deadline_at" > "petitions"."published_at"
      )),
	CONSTRAINT "petitions_answer_check" CHECK ((
        "petitions"."lifecycle" = 'answered'
        and "petitions"."answered_at" is not null
        and "petitions"."answered_at" >= "petitions"."signature_deadline_at"
        and "petitions"."response_json" is not null
        and "petitions"."responsible_kind" is not null
      ) or (
        "petitions"."lifecycle" <> 'answered'
        and "petitions"."answered_at" is null
      )),
	CONSTRAINT "petitions_revision_check" CHECK ("petitions"."revision" >= 0),
	CONSTRAINT "petitions_timestamp_check" CHECK ("petitions"."updated_at" >= "petitions"."created_at"
        and ("petitions"."published_at" is null or "petitions"."published_at" >= "petitions"."created_at")
        and ("petitions"."answered_at" is null or "petitions"."answered_at" >= "petitions"."published_at"))
);
--> statement-breakpoint
ALTER TABLE "petition_files" ADD CONSTRAINT "petition_files_petition_id_petitions_id_fk" FOREIGN KEY ("petition_id") REFERENCES "public"."petitions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "petition_files" ADD CONSTRAINT "petition_files_object_id_stored_objects_id_fk" FOREIGN KEY ("object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "petition_lifecycle_events" ADD CONSTRAINT "petition_lifecycle_events_petition_id_petitions_id_fk" FOREIGN KEY ("petition_id") REFERENCES "public"."petitions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "petition_notification_deliveries" ADD CONSTRAINT "petition_notification_deliveries_petition_id_petitions_id_fk" FOREIGN KEY ("petition_id") REFERENCES "public"."petitions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "petition_outbox_intents" ADD CONSTRAINT "petition_outbox_intents_petition_id_petitions_id_fk" FOREIGN KEY ("petition_id") REFERENCES "public"."petitions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "petition_outbox_intents" ADD CONSTRAINT "petition_outbox_intents_lifecycle_event_id_petition_lifecycle_events_id_fk" FOREIGN KEY ("lifecycle_event_id") REFERENCES "public"."petition_lifecycle_events"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "petition_reception_contacts" ADD CONSTRAINT "petition_reception_contacts_reception_point_id_petition_reception_points_id_fk" FOREIGN KEY ("reception_point_id") REFERENCES "public"."petition_reception_points"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "petition_reception_schedules" ADD CONSTRAINT "petition_reception_schedules_reception_point_id_petition_reception_points_id_fk" FOREIGN KEY ("reception_point_id") REFERENCES "public"."petition_reception_points"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "petition_settings_documents" ADD CONSTRAINT "petition_settings_documents_settings_singleton_petition_settings_singleton_fk" FOREIGN KEY ("settings_singleton") REFERENCES "public"."petition_settings"("singleton") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "petition_settings_documents" ADD CONSTRAINT "petition_settings_documents_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "petition_settings_news" ADD CONSTRAINT "petition_settings_news_settings_singleton_petition_settings_singleton_fk" FOREIGN KEY ("settings_singleton") REFERENCES "public"."petition_settings"("singleton") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "petition_settings_news" ADD CONSTRAINT "petition_settings_news_news_article_id_news_articles_id_fk" FOREIGN KEY ("news_article_id") REFERENCES "public"."news_articles"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "petition_votes" ADD CONSTRAINT "petition_votes_petition_id_petitions_id_fk" FOREIGN KEY ("petition_id") REFERENCES "public"."petitions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "petitions" ADD CONSTRAINT "petitions_category_id_petition_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."petition_categories"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "petitions" ADD CONSTRAINT "petitions_responsible_community_unit_id_community_structure_units_id_fk" FOREIGN KEY ("responsible_community_unit_id") REFERENCES "public"."community_structure_units"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "petitions" ADD CONSTRAINT "petitions_responsible_enterprise_id_enterprises_id_fk" FOREIGN KEY ("responsible_enterprise_id") REFERENCES "public"."enterprises"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "petition_categories_code_unique" ON "petition_categories" USING btree ("code");--> statement-breakpoint
CREATE INDEX "petition_categories_active_position_index" ON "petition_categories" USING btree ("is_active","position","id");--> statement-breakpoint
CREATE UNIQUE INDEX "petition_files_object_unique" ON "petition_files" USING btree ("petition_id","object_id");--> statement-breakpoint
CREATE UNIQUE INDEX "petition_files_role_position_unique" ON "petition_files" USING btree ("petition_id","role","position");--> statement-breakpoint
CREATE INDEX "petition_files_object_index" ON "petition_files" USING btree ("object_id","petition_id");--> statement-breakpoint
CREATE UNIQUE INDEX "petition_lifecycle_events_position_unique" ON "petition_lifecycle_events" USING btree ("petition_id","position");--> statement-breakpoint
CREATE INDEX "petition_lifecycle_events_time_index" ON "petition_lifecycle_events" USING btree ("petition_id","created_at","id");--> statement-breakpoint
CREATE INDEX "petition_notification_deliveries_queue_index" ON "petition_notification_deliveries" USING btree ("state","next_attempt_at","id");--> statement-breakpoint
CREATE INDEX "petition_notification_deliveries_petition_index" ON "petition_notification_deliveries" USING btree ("petition_id","created_at","id");--> statement-breakpoint
CREATE INDEX "petition_outbox_intents_available_index" ON "petition_outbox_intents" USING btree ("available_at","id");--> statement-breakpoint
CREATE INDEX "petition_outbox_intents_petition_index" ON "petition_outbox_intents" USING btree ("petition_id","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "petition_reception_contacts_position_unique" ON "petition_reception_contacts" USING btree ("reception_point_id","position");--> statement-breakpoint
CREATE INDEX "petition_reception_points_active_position_index" ON "petition_reception_points" USING btree ("is_active","position","id");--> statement-breakpoint
CREATE UNIQUE INDEX "petition_reception_schedules_position_unique" ON "petition_reception_schedules" USING btree ("reception_point_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "petition_settings_documents_position_unique" ON "petition_settings_documents" USING btree ("settings_singleton","position");--> statement-breakpoint
CREATE UNIQUE INDEX "petition_settings_news_position_unique" ON "petition_settings_news" USING btree ("settings_singleton","position");--> statement-breakpoint
CREATE INDEX "petition_votes_actor_signed_index" ON "petition_votes" USING btree ("actor_id","signed_at","petition_id");--> statement-breakpoint
CREATE INDEX "petition_votes_petition_signed_index" ON "petition_votes" USING btree ("petition_id","signed_at","actor_id");--> statement-breakpoint
CREATE UNIQUE INDEX "petitions_number_unique" ON "petitions" USING btree ("number");--> statement-breakpoint
CREATE INDEX "petitions_public_lifecycle_published_index" ON "petitions" USING btree ("lifecycle","published_at","id");--> statement-breakpoint
CREATE INDEX "petitions_author_created_index" ON "petitions" USING btree ("author_actor_id","created_at","id");--> statement-breakpoint
CREATE INDEX "petitions_admin_updated_index" ON "petitions" USING btree ("updated_at","id");--> statement-breakpoint
CREATE INDEX "petitions_category_filter_index" ON "petitions" USING btree ("category_id","id");--> statement-breakpoint
CREATE INDEX "petitions_responsible_filter_index" ON "petitions" USING btree ("responsible_reference_id","id");
