CREATE TYPE "public"."appeal_file_media_type" AS ENUM('image/jpeg', 'image/png', 'video/mp4', 'application/pdf');--> statement-breakpoint
CREATE TYPE "public"."appeal_file_role" AS ENUM('cover', 'gallery', 'video', 'document');--> statement-breakpoint
CREATE TYPE "public"."appeal_notification_state" AS ENUM('pending', 'delivered', 'failed', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."appeal_responsible_kind" AS ENUM('community-structure-unit', 'enterprise');--> statement-breakpoint
CREATE TYPE "public"."appeal_source" AS ENUM('citizen', 'admin');--> statement-breakpoint
CREATE TYPE "public"."appeal_status_behavior" AS ENUM('submitted', 'in-review', 'action-required', 'resolved', 'rejected', 'legacy-other');--> statement-breakpoint
CREATE TYPE "public"."appeal_type" AS ENUM('proposal', 'complaint', 'application');--> statement-breakpoint
CREATE TABLE "appeal_files" (
	"id" uuid PRIMARY KEY NOT NULL,
	"appeal_id" uuid NOT NULL,
	"object_id" uuid NOT NULL,
	"role" "appeal_file_role" NOT NULL,
	"title" varchar(300),
	"position" integer NOT NULL,
	"original_name" varchar(1024) NOT NULL,
	"media_type" "appeal_file_media_type" NOT NULL,
	"byte_size" integer NOT NULL,
	CONSTRAINT "appeal_files_position_check" CHECK ("appeal_files"."position" between 0 and 1000000
        and ("appeal_files"."role" <> 'cover' or "appeal_files"."position" = 0)),
	CONSTRAINT "appeal_files_role_media_check" CHECK ((
        "appeal_files"."role" in ('cover', 'gallery')
        and "appeal_files"."media_type" in ('image/jpeg', 'image/png')
      ) or (
        "appeal_files"."role" = 'video'
        and "appeal_files"."media_type" = 'video/mp4'
      ) or (
        "appeal_files"."role" = 'document'
        and "appeal_files"."media_type" = 'application/pdf'
      )),
	CONSTRAINT "appeal_files_snapshot_check" CHECK (length(btrim("appeal_files"."original_name")) between 1 and 1024
        and "appeal_files"."original_name" = btrim("appeal_files"."original_name")
        and "appeal_files"."byte_size" between 1 and 10485760
        and (
          "appeal_files"."title" is null
          or (
            length(btrim("appeal_files"."title")) between 1 and 300
            and "appeal_files"."title" = btrim("appeal_files"."title")
          )
        ))
);
--> statement-breakpoint
CREATE TABLE "appeal_notification_deliveries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"appeal_id" uuid NOT NULL,
	"template_key" varchar(200) NOT NULL,
	"state" "appeal_notification_state" NOT NULL,
	"attempt_count" integer NOT NULL,
	"next_attempt_at" timestamp with time zone,
	"delivered_at" timestamp with time zone,
	"last_error_code" varchar(200),
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "appeal_notification_deliveries_template_check" CHECK (length(btrim("appeal_notification_deliveries"."template_key")) between 1 and 200
        and "appeal_notification_deliveries"."template_key" = btrim("appeal_notification_deliveries"."template_key")),
	CONSTRAINT "appeal_notification_deliveries_attempt_check" CHECK ("appeal_notification_deliveries"."attempt_count" between 0 and 1000),
	CONSTRAINT "appeal_notification_deliveries_state_check" CHECK ((
        "appeal_notification_deliveries"."state" = 'pending'
        and "appeal_notification_deliveries"."next_attempt_at" is not null
        and "appeal_notification_deliveries"."delivered_at" is null
        and "appeal_notification_deliveries"."last_error_code" is null
      ) or (
        "appeal_notification_deliveries"."state" = 'delivered'
        and "appeal_notification_deliveries"."next_attempt_at" is null
        and "appeal_notification_deliveries"."delivered_at" is not null
        and "appeal_notification_deliveries"."last_error_code" is null
      ) or (
        "appeal_notification_deliveries"."state" in ('failed', 'cancelled')
        and "appeal_notification_deliveries"."next_attempt_at" is null
        and "appeal_notification_deliveries"."delivered_at" is null
      )),
	CONSTRAINT "appeal_notification_deliveries_timestamp_check" CHECK ("appeal_notification_deliveries"."updated_at" >= "appeal_notification_deliveries"."created_at"
        and (
          "appeal_notification_deliveries"."next_attempt_at" is null
          or "appeal_notification_deliveries"."next_attempt_at" >= "appeal_notification_deliveries"."created_at"
        )
        and (
          "appeal_notification_deliveries"."delivered_at" is null
          or "appeal_notification_deliveries"."delivered_at" >= "appeal_notification_deliveries"."created_at"
        )),
	CONSTRAINT "appeal_notification_deliveries_error_check" CHECK ("appeal_notification_deliveries"."last_error_code" is null or (
        length(btrim("appeal_notification_deliveries"."last_error_code")) between 1 and 200
        and "appeal_notification_deliveries"."last_error_code" = btrim("appeal_notification_deliveries"."last_error_code")
      ))
);
--> statement-breakpoint
CREATE TABLE "appeal_settings" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"profile_requirements_json" jsonb NOT NULL,
	"rules_content_json" jsonb NOT NULL,
	"rules_content_html" text NOT NULL,
	"rules_version" varchar(100) NOT NULL,
	"rules_effective_at" timestamp with time zone NOT NULL,
	"terms_content_json" jsonb NOT NULL,
	"terms_content_html" text NOT NULL,
	"terms_version" varchar(100) NOT NULL,
	"terms_effective_at" timestamp with time zone NOT NULL,
	"reminder_after_hours" integer,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "appeal_settings_singleton_check" CHECK ("appeal_settings"."singleton" = true),
	CONSTRAINT "appeal_settings_profile_requirements_check" CHECK (jsonb_typeof("appeal_settings"."profile_requirements_json") = 'object'),
	CONSTRAINT "appeal_settings_policy_content_check" CHECK (jsonb_typeof("appeal_settings"."rules_content_json") = 'object'
        and jsonb_typeof("appeal_settings"."terms_content_json") = 'object'
        and octet_length("appeal_settings"."rules_content_html") <= 1000000
        and octet_length("appeal_settings"."terms_content_html") <= 1000000),
	CONSTRAINT "appeal_settings_policy_version_check" CHECK (length(btrim("appeal_settings"."rules_version")) between 1 and 100
        and "appeal_settings"."rules_version" = btrim("appeal_settings"."rules_version")
        and length(btrim("appeal_settings"."terms_version")) between 1 and 100
        and "appeal_settings"."terms_version" = btrim("appeal_settings"."terms_version")),
	CONSTRAINT "appeal_settings_reminder_check" CHECK ("appeal_settings"."reminder_after_hours" is null or "appeal_settings"."reminder_after_hours" between 1 and 8760),
	CONSTRAINT "appeal_settings_revision_check" CHECK ("appeal_settings"."revision" >= 0),
	CONSTRAINT "appeal_settings_timestamp_check" CHECK ("appeal_settings"."updated_at" >= "appeal_settings"."created_at")
);
--> statement-breakpoint
CREATE TABLE "appeal_settings_documents" (
	"settings_singleton" boolean NOT NULL,
	"document_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "appeal_settings_documents_primary" PRIMARY KEY("settings_singleton","document_id"),
	CONSTRAINT "appeal_settings_documents_singleton_check" CHECK ("appeal_settings_documents"."settings_singleton" = true),
	CONSTRAINT "appeal_settings_documents_position_check" CHECK ("appeal_settings_documents"."position" between 0 and 1000000)
);
--> statement-breakpoint
CREATE TABLE "appeal_state" (
	"singleton" boolean PRIMARY KEY DEFAULT true NOT NULL,
	"number_sequence" integer NOT NULL,
	"workflow_revision" integer NOT NULL,
	CONSTRAINT "appeal_state_singleton_check" CHECK ("appeal_state"."singleton" = true),
	CONSTRAINT "appeal_state_number_sequence_check" CHECK ("appeal_state"."number_sequence" >= 0),
	CONSTRAINT "appeal_state_workflow_revision_check" CHECK ("appeal_state"."workflow_revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "appeal_status_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"appeal_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"from_status_snapshot" jsonb,
	"to_status_snapshot" jsonb NOT NULL,
	"actor_snapshot" jsonb NOT NULL,
	"reason" varchar(1000),
	"created_at" timestamp with time zone NOT NULL,
	"imported" boolean NOT NULL,
	CONSTRAINT "appeal_status_events_position_check" CHECK ("appeal_status_events"."position" between 0 and 1000000),
	CONSTRAINT "appeal_status_events_snapshot_check" CHECK (jsonb_typeof("appeal_status_events"."to_status_snapshot") = 'object'
        and jsonb_typeof("appeal_status_events"."actor_snapshot") = 'object'
        and (
          ("appeal_status_events"."position" = 0 and "appeal_status_events"."from_status_snapshot" is null)
          or (
            "appeal_status_events"."position" > 0
            and jsonb_typeof("appeal_status_events"."from_status_snapshot") = 'object'
          )
        )),
	CONSTRAINT "appeal_status_events_reason_check" CHECK ("appeal_status_events"."reason" is null or (
        length(btrim("appeal_status_events"."reason")) between 1 and 1000
        and "appeal_status_events"."reason" = btrim("appeal_status_events"."reason")
      ))
);
--> statement-breakpoint
CREATE TABLE "appeal_status_transitions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"from_status_id" uuid NOT NULL,
	"to_status_id" uuid NOT NULL,
	"requires_response" boolean NOT NULL,
	"requires_responsible" boolean NOT NULL,
	"is_active" boolean NOT NULL,
	"revision" integer NOT NULL,
	CONSTRAINT "appeal_status_transitions_edge_check" CHECK ("appeal_status_transitions"."from_status_id" <> "appeal_status_transitions"."to_status_id"),
	CONSTRAINT "appeal_status_transitions_revision_check" CHECK ("appeal_status_transitions"."revision" >= 0)
);
--> statement-breakpoint
CREATE TABLE "appeal_statuses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"code" varchar(100) NOT NULL,
	"label" varchar(200) NOT NULL,
	"color" varchar(7) NOT NULL,
	"behavior" "appeal_status_behavior" NOT NULL,
	"is_public" boolean NOT NULL,
	"is_initial" boolean NOT NULL,
	"is_terminal" boolean NOT NULL,
	"is_active" boolean NOT NULL,
	"position" integer NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "appeal_statuses_code_check" CHECK ("appeal_statuses"."code" = lower(btrim("appeal_statuses"."code"))
        and "appeal_statuses"."code" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "appeal_statuses_label_check" CHECK (length(btrim("appeal_statuses"."label")) between 1 and 200
        and "appeal_statuses"."label" = btrim("appeal_statuses"."label")),
	CONSTRAINT "appeal_statuses_color_check" CHECK ("appeal_statuses"."color" ~ '^#[0-9a-f]{6}$'),
	CONSTRAINT "appeal_statuses_initial_check" CHECK (not "appeal_statuses"."is_initial" or (
        "appeal_statuses"."is_active"
        and not "appeal_statuses"."is_terminal"
        and "appeal_statuses"."behavior" <> 'legacy-other'
      )),
	CONSTRAINT "appeal_statuses_position_check" CHECK ("appeal_statuses"."position" between 0 and 1000000),
	CONSTRAINT "appeal_statuses_revision_check" CHECK ("appeal_statuses"."revision" >= 0),
	CONSTRAINT "appeal_statuses_timestamp_check" CHECK ("appeal_statuses"."updated_at" >= "appeal_statuses"."created_at")
);
--> statement-breakpoint
CREATE TABLE "appeal_topics" (
	"id" uuid PRIMARY KEY NOT NULL,
	"code" varchar(100) NOT NULL,
	"label" varchar(200) NOT NULL,
	"color" varchar(7),
	"is_active" boolean NOT NULL,
	"position" integer NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "appeal_topics_code_check" CHECK ("appeal_topics"."code" = lower(btrim("appeal_topics"."code"))
        and "appeal_topics"."code" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
	CONSTRAINT "appeal_topics_label_check" CHECK (length(btrim("appeal_topics"."label")) between 1 and 200
        and "appeal_topics"."label" = btrim("appeal_topics"."label")),
	CONSTRAINT "appeal_topics_color_check" CHECK ("appeal_topics"."color" is null or "appeal_topics"."color" ~ '^#[0-9a-f]{6}$'),
	CONSTRAINT "appeal_topics_position_check" CHECK ("appeal_topics"."position" between 0 and 1000000),
	CONSTRAINT "appeal_topics_revision_check" CHECK ("appeal_topics"."revision" >= 0),
	CONSTRAINT "appeal_topics_timestamp_check" CHECK ("appeal_topics"."updated_at" >= "appeal_topics"."created_at")
);
--> statement-breakpoint
CREATE TABLE "appeals" (
	"id" uuid PRIMARY KEY NOT NULL,
	"number" varchar(100) NOT NULL,
	"source" "appeal_source" NOT NULL,
	"type" "appeal_type" NOT NULL,
	"is_public" boolean NOT NULL,
	"topic_id" uuid NOT NULL,
	"status_id" uuid NOT NULL,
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
	"address_json" jsonb,
	"responsible_kind" "appeal_responsible_kind",
	"responsible_reference_id" uuid,
	"responsible_community_unit_id" uuid,
	"responsible_enterprise_id" uuid,
	"responsible_title" varchar(500),
	"responsible_public_path" varchar(500),
	"responsible_is_historical" boolean,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "appeals_number_check" CHECK (length(btrim("appeals"."number")) between 1 and 100
        and "appeals"."number" = btrim("appeals"."number")),
	CONSTRAINT "appeals_actor_snapshot_check" CHECK (length(btrim("appeals"."author_display_name")) between 1 and 300
        and "appeals"."author_display_name" = btrim("appeals"."author_display_name")
        and length(btrim("appeals"."submitted_by_display_name")) between 1 and 300
        and "appeals"."submitted_by_display_name" = btrim("appeals"."submitted_by_display_name")
        and ("appeals"."author_email" is null or "appeals"."author_email" = btrim("appeals"."author_email"))
        and ("appeals"."author_phone" is null or "appeals"."author_phone" = btrim("appeals"."author_phone"))
        and ("appeals"."submitted_by_email" is null or "appeals"."submitted_by_email" = btrim("appeals"."submitted_by_email"))
        and ("appeals"."submitted_by_phone" is null or "appeals"."submitted_by_phone" = btrim("appeals"."submitted_by_phone"))),
	CONSTRAINT "appeals_source_actor_check" CHECK ("appeals"."source" <> 'citizen' or (
        "appeals"."author_actor_id" = "appeals"."submitted_by_actor_id"
        and "appeals"."author_display_name" = "appeals"."submitted_by_display_name"
        and "appeals"."author_email" is not distinct from "appeals"."submitted_by_email"
        and "appeals"."author_phone" is not distinct from "appeals"."submitted_by_phone"
      )),
	CONSTRAINT "appeals_body_check" CHECK (jsonb_typeof("appeals"."body_json") = 'object'
        and length(btrim("appeals"."body_text")) > 0
        and octet_length("appeals"."body_html") <= 1000000),
	CONSTRAINT "appeals_response_check" CHECK ((
        "appeals"."response_json" is null
        and "appeals"."response_html" is null
        and "appeals"."response_text" is null
      ) or (
        jsonb_typeof("appeals"."response_json") = 'object'
        and "appeals"."response_html" is not null
        and octet_length("appeals"."response_html") <= 1000000
        and "appeals"."response_text" is not null
      )),
	CONSTRAINT "appeals_address_check" CHECK ("appeals"."address_json" is null or (
        jsonb_typeof("appeals"."address_json") = 'object'
        and "appeals"."address_json" ? 'latitude'
        and "appeals"."address_json" ? 'longitude'
        and (
          (
            "appeals"."address_json"->'latitude' = 'null'::jsonb
            and "appeals"."address_json"->'longitude' = 'null'::jsonb
          ) or (
            jsonb_typeof("appeals"."address_json"->'latitude') = 'number'
            and jsonb_typeof("appeals"."address_json"->'longitude') = 'number'
            and ("appeals"."address_json"->>'latitude')::numeric between -90 and 90
            and ("appeals"."address_json"->>'longitude')::numeric between -180 and 180
          )
        )
      )),
	CONSTRAINT "appeals_responsible_check" CHECK ((
        "appeals"."responsible_kind" is null
        and "appeals"."responsible_reference_id" is null
        and "appeals"."responsible_community_unit_id" is null
        and "appeals"."responsible_enterprise_id" is null
        and "appeals"."responsible_title" is null
        and "appeals"."responsible_public_path" is null
        and "appeals"."responsible_is_historical" is null
      ) or (
        "appeals"."responsible_kind" = 'community-structure-unit'
        and "appeals"."responsible_reference_id" is not null
        and "appeals"."responsible_title" is not null
        and "appeals"."responsible_is_historical" is not null
        and "appeals"."responsible_enterprise_id" is null
        and (
          (
            not "appeals"."responsible_is_historical"
            and "appeals"."responsible_community_unit_id" = "appeals"."responsible_reference_id"
          ) or (
            "appeals"."responsible_is_historical"
            and "appeals"."responsible_community_unit_id" is null
          )
        )
      ) or (
        "appeals"."responsible_kind" = 'enterprise'
        and "appeals"."responsible_reference_id" is not null
        and "appeals"."responsible_title" is not null
        and "appeals"."responsible_is_historical" is not null
        and "appeals"."responsible_community_unit_id" is null
        and (
          (
            not "appeals"."responsible_is_historical"
            and "appeals"."responsible_enterprise_id" = "appeals"."responsible_reference_id"
          ) or (
            "appeals"."responsible_is_historical"
            and "appeals"."responsible_enterprise_id" is null
          )
        )
      )),
	CONSTRAINT "appeals_responsible_snapshot_check" CHECK ("appeals"."responsible_title" is null or (
        length(btrim("appeals"."responsible_title")) between 1 and 500
        and "appeals"."responsible_title" = btrim("appeals"."responsible_title")
        and (
          "appeals"."responsible_public_path" is null
          or left("appeals"."responsible_public_path", 1) = '/'
        )
      )),
	CONSTRAINT "appeals_revision_check" CHECK ("appeals"."revision" >= 0),
	CONSTRAINT "appeals_timestamp_check" CHECK ("appeals"."updated_at" >= "appeals"."created_at")
);
--> statement-breakpoint
ALTER TABLE "appeal_files" ADD CONSTRAINT "appeal_files_appeal_id_appeals_id_fk" FOREIGN KEY ("appeal_id") REFERENCES "public"."appeals"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "appeal_files" ADD CONSTRAINT "appeal_files_object_id_stored_objects_id_fk" FOREIGN KEY ("object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "appeal_notification_deliveries" ADD CONSTRAINT "appeal_notification_deliveries_appeal_id_appeals_id_fk" FOREIGN KEY ("appeal_id") REFERENCES "public"."appeals"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "appeal_settings_documents" ADD CONSTRAINT "appeal_settings_documents_settings_singleton_appeal_settings_singleton_fk" FOREIGN KEY ("settings_singleton") REFERENCES "public"."appeal_settings"("singleton") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "appeal_settings_documents" ADD CONSTRAINT "appeal_settings_documents_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "appeal_status_events" ADD CONSTRAINT "appeal_status_events_appeal_id_appeals_id_fk" FOREIGN KEY ("appeal_id") REFERENCES "public"."appeals"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "appeal_status_transitions" ADD CONSTRAINT "appeal_status_transitions_from_status_id_appeal_statuses_id_fk" FOREIGN KEY ("from_status_id") REFERENCES "public"."appeal_statuses"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "appeal_status_transitions" ADD CONSTRAINT "appeal_status_transitions_to_status_id_appeal_statuses_id_fk" FOREIGN KEY ("to_status_id") REFERENCES "public"."appeal_statuses"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_topic_id_appeal_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."appeal_topics"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_status_id_appeal_statuses_id_fk" FOREIGN KEY ("status_id") REFERENCES "public"."appeal_statuses"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_responsible_community_unit_id_community_structure_units_id_fk" FOREIGN KEY ("responsible_community_unit_id") REFERENCES "public"."community_structure_units"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "appeals" ADD CONSTRAINT "appeals_responsible_enterprise_id_enterprises_id_fk" FOREIGN KEY ("responsible_enterprise_id") REFERENCES "public"."enterprises"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "appeal_files_object_unique" ON "appeal_files" USING btree ("appeal_id","object_id");--> statement-breakpoint
CREATE UNIQUE INDEX "appeal_files_role_position_unique" ON "appeal_files" USING btree ("appeal_id","role","position");--> statement-breakpoint
CREATE INDEX "appeal_files_object_index" ON "appeal_files" USING btree ("object_id","appeal_id");--> statement-breakpoint
CREATE INDEX "appeal_notification_deliveries_queue_index" ON "appeal_notification_deliveries" USING btree ("state","next_attempt_at","id");--> statement-breakpoint
CREATE INDEX "appeal_notification_deliveries_appeal_index" ON "appeal_notification_deliveries" USING btree ("appeal_id","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "appeal_settings_documents_position_unique" ON "appeal_settings_documents" USING btree ("settings_singleton","position");--> statement-breakpoint
CREATE INDEX "appeal_settings_documents_document_index" ON "appeal_settings_documents" USING btree ("document_id");--> statement-breakpoint
CREATE UNIQUE INDEX "appeal_status_events_position_unique" ON "appeal_status_events" USING btree ("appeal_id","position");--> statement-breakpoint
CREATE INDEX "appeal_status_events_time_index" ON "appeal_status_events" USING btree ("appeal_id","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "appeal_status_transitions_edge_unique" ON "appeal_status_transitions" USING btree ("from_status_id","to_status_id");--> statement-breakpoint
CREATE INDEX "appeal_status_transitions_active_from_index" ON "appeal_status_transitions" USING btree ("is_active","from_status_id","to_status_id");--> statement-breakpoint
CREATE UNIQUE INDEX "appeal_statuses_code_unique" ON "appeal_statuses" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "appeal_statuses_active_initial_unique" ON "appeal_statuses" USING btree ("is_initial") WHERE "appeal_statuses"."is_active" and "appeal_statuses"."is_initial";--> statement-breakpoint
CREATE INDEX "appeal_statuses_active_position_index" ON "appeal_statuses" USING btree ("is_active","position","id");--> statement-breakpoint
CREATE UNIQUE INDEX "appeal_topics_code_unique" ON "appeal_topics" USING btree ("code");--> statement-breakpoint
CREATE INDEX "appeal_topics_active_position_index" ON "appeal_topics" USING btree ("is_active","position","id");--> statement-breakpoint
CREATE UNIQUE INDEX "appeals_number_unique" ON "appeals" USING btree ("number");--> statement-breakpoint
CREATE INDEX "appeals_public_status_created_index" ON "appeals" USING btree ("is_public","status_id","created_at","id");--> statement-breakpoint
CREATE INDEX "appeals_author_created_index" ON "appeals" USING btree ("author_actor_id","created_at","id");--> statement-breakpoint
CREATE INDEX "appeals_admin_updated_index" ON "appeals" USING btree ("updated_at","id");--> statement-breakpoint
CREATE INDEX "appeals_topic_filter_index" ON "appeals" USING btree ("topic_id","id");--> statement-breakpoint
CREATE INDEX "appeals_type_filter_index" ON "appeals" USING btree ("type","id");--> statement-breakpoint
CREATE INDEX "appeals_responsible_filter_index" ON "appeals" USING btree ("responsible_reference_id","id");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "appeal_require_exactly_one_initial_status"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF (
    SELECT count(*)
    FROM "appeal_statuses"
    WHERE "is_active" AND "is_initial"
  ) <> 1 THEN
    RAISE EXCEPTION
      'Appeals requires exactly one active initial status'
      USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;
--> statement-breakpoint
CREATE CONSTRAINT TRIGGER "appeal_statuses_exactly_one_initial"
AFTER INSERT OR UPDATE OR DELETE ON "appeal_statuses"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION "appeal_require_exactly_one_initial_status"();
