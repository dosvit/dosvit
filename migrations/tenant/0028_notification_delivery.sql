CREATE TYPE "public"."notification_attempt_outcome" AS ENUM('delivered', 'temporary-failure', 'permanent-failure');--> statement-breakpoint
CREATE TYPE "public"."notification_request_state" AS ENUM('pending', 'processing', 'delivered', 'failed', 'cancelled', 'suppressed');--> statement-breakpoint
CREATE TABLE "notification_attempts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"request_id" uuid NOT NULL,
	"attempt_number" integer NOT NULL,
	"outcome" "notification_attempt_outcome" NOT NULL,
	"error_code" varchar(64),
	"provider_message_id" varchar(500),
	"started_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "notification_attempts_number_check" CHECK ("notification_attempts"."attempt_number" between 1 and 100),
	CONSTRAINT "notification_attempts_result_shape_check" CHECK ((
          "notification_attempts"."outcome" = 'delivered'
          and "notification_attempts"."provider_message_id" is not null
          and "notification_attempts"."error_code" is null
        ) or (
          "notification_attempts"."outcome" in ('temporary-failure', 'permanent-failure')
          and "notification_attempts"."provider_message_id" is null
          and "notification_attempts"."error_code" is not null
          and "notification_attempts"."error_code" ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$'
        )),
	CONSTRAINT "notification_attempts_timestamps_check" CHECK ("notification_attempts"."completed_at" >= "notification_attempts"."started_at")
);
--> statement-breakpoint
CREATE TABLE "notification_requests" (
	"id" uuid PRIMARY KEY NOT NULL,
	"feature_key" varchar(64) NOT NULL,
	"template_key" varchar(96) NOT NULL,
	"template_version" integer NOT NULL,
	"recipient_email" varchar(254) NOT NULL,
	"recipient_display_name" varchar(300),
	"payload" jsonb NOT NULL,
	"idempotency_key" varchar(128) NOT NULL,
	"state" "notification_request_state" DEFAULT 'pending' NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"available_at" timestamp with time zone NOT NULL,
	"lease_token" uuid,
	"lease_until" timestamp with time zone,
	"provider_message_id" varchar(500),
	"last_error_code" varchar(64),
	"delivered_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "notification_requests_feature_key_check" CHECK ("notification_requests"."feature_key" ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$'),
	CONSTRAINT "notification_requests_template_key_check" CHECK ("notification_requests"."template_key" ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$'),
	CONSTRAINT "notification_requests_idempotency_key_check" CHECK ("notification_requests"."idempotency_key" ~ '^[A-Za-z0-9][A-Za-z0-9:._-]*$'),
	CONSTRAINT "notification_requests_recipient_check" CHECK ("notification_requests"."recipient_email" = lower(btrim("notification_requests"."recipient_email"))
        and position('@' in "notification_requests"."recipient_email") > 1),
	CONSTRAINT "notification_requests_payload_check" CHECK (jsonb_typeof("notification_requests"."payload") = 'object'
        and octet_length("notification_requests"."payload"::text) <= 100000),
	CONSTRAINT "notification_requests_attempt_count_check" CHECK ("notification_requests"."attempt_count" between 0 and 100),
	CONSTRAINT "notification_requests_error_code_check" CHECK ("notification_requests"."last_error_code" is null or "notification_requests"."last_error_code" ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$'),
	CONSTRAINT "notification_requests_state_shape_check" CHECK ((
          "notification_requests"."state" = 'processing'
          and "notification_requests"."lease_token" is not null
          and "notification_requests"."lease_until" is not null
          and "notification_requests"."delivered_at" is null
          and "notification_requests"."provider_message_id" is null
        ) or (
          "notification_requests"."state" = 'delivered'
          and "notification_requests"."lease_token" is null
          and "notification_requests"."lease_until" is null
          and "notification_requests"."delivered_at" is not null
          and "notification_requests"."provider_message_id" is not null
        ) or (
          "notification_requests"."state" in ('pending', 'failed', 'cancelled', 'suppressed')
          and "notification_requests"."lease_token" is null
          and "notification_requests"."lease_until" is null
          and "notification_requests"."delivered_at" is null
          and "notification_requests"."provider_message_id" is null
        )),
	CONSTRAINT "notification_requests_timestamps_check" CHECK ("notification_requests"."updated_at" >= "notification_requests"."created_at"
        and "notification_requests"."available_at" >= "notification_requests"."created_at"
        and ("notification_requests"."lease_until" is null or "notification_requests"."lease_until" > "notification_requests"."updated_at")
        and ("notification_requests"."delivered_at" is null or "notification_requests"."delivered_at" >= "notification_requests"."created_at"))
);
--> statement-breakpoint
CREATE TABLE "notification_suppressions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"recipient_email" varchar(254) NOT NULL,
	"feature_key" varchar(64),
	"template_key" varchar(96),
	"reason_code" varchar(64) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"lifted_at" timestamp with time zone,
	CONSTRAINT "notification_suppressions_recipient_check" CHECK ("notification_suppressions"."recipient_email" = lower(btrim("notification_suppressions"."recipient_email"))
        and position('@' in "notification_suppressions"."recipient_email") > 1),
	CONSTRAINT "notification_suppressions_scope_check" CHECK (("notification_suppressions"."feature_key" is null or "notification_suppressions"."feature_key" ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$')
        and ("notification_suppressions"."template_key" is null or "notification_suppressions"."template_key" ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$')
        and ("notification_suppressions"."template_key" is null or "notification_suppressions"."feature_key" is not null)),
	CONSTRAINT "notification_suppressions_reason_check" CHECK ("notification_suppressions"."reason_code" ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$'),
	CONSTRAINT "notification_suppressions_timestamps_check" CHECK ("notification_suppressions"."lifted_at" is null or "notification_suppressions"."lifted_at" >= "notification_suppressions"."created_at")
);
--> statement-breakpoint
ALTER TABLE "notification_attempts" ADD CONSTRAINT "notification_attempts_request_id_notification_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."notification_requests"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "notification_attempts_request_number_unique" ON "notification_attempts" USING btree ("request_id","attempt_number");--> statement-breakpoint
CREATE INDEX "notification_attempts_completed_index" ON "notification_attempts" USING btree ("completed_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "notification_requests_logical_unique" ON "notification_requests" USING btree ("feature_key","idempotency_key","recipient_email");--> statement-breakpoint
CREATE INDEX "notification_requests_queue_index" ON "notification_requests" USING btree ("state","available_at","id");--> statement-breakpoint
CREATE INDEX "notification_requests_feature_index" ON "notification_requests" USING btree ("feature_key","created_at","id");--> statement-breakpoint
CREATE UNIQUE INDEX "notification_suppressions_active_scope_unique" ON "notification_suppressions" USING btree ("recipient_email",coalesce("feature_key", '*'),coalesce("template_key", '*')) WHERE "notification_suppressions"."lifted_at" is null;--> statement-breakpoint
CREATE INDEX "notification_suppressions_recipient_index" ON "notification_suppressions" USING btree ("recipient_email","created_at");--> statement-breakpoint
CREATE FUNCTION "dosvit_protect_notification_request_identity"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
	IF
		OLD."id" IS DISTINCT FROM NEW."id"
		OR OLD."feature_key" IS DISTINCT FROM NEW."feature_key"
		OR OLD."template_key" IS DISTINCT FROM NEW."template_key"
		OR OLD."template_version" IS DISTINCT FROM NEW."template_version"
		OR OLD."recipient_email" IS DISTINCT FROM NEW."recipient_email"
		OR OLD."recipient_display_name" IS DISTINCT FROM NEW."recipient_display_name"
		OR OLD."payload" IS DISTINCT FROM NEW."payload"
		OR OLD."idempotency_key" IS DISTINCT FROM NEW."idempotency_key"
		OR OLD."created_at" IS DISTINCT FROM NEW."created_at"
	THEN
		RAISE EXCEPTION 'notification request identity and content are immutable'
			USING ERRCODE = '55000';
	END IF;
	RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "notification_requests_immutable_content"
BEFORE UPDATE ON "notification_requests"
FOR EACH ROW
EXECUTE FUNCTION "dosvit_protect_notification_request_identity"();--> statement-breakpoint
CREATE FUNCTION "dosvit_reject_notification_attempt_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
	RAISE EXCEPTION 'notification attempts are append-only'
		USING ERRCODE = '55000';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "notification_attempts_no_update_or_delete"
BEFORE UPDATE OR DELETE ON "notification_attempts"
FOR EACH ROW
EXECUTE FUNCTION "dosvit_reject_notification_attempt_mutation"();--> statement-breakpoint
CREATE TRIGGER "notification_attempts_no_truncate"
BEFORE TRUNCATE ON "notification_attempts"
FOR EACH STATEMENT
EXECUTE FUNCTION "dosvit_reject_notification_attempt_mutation"();--> statement-breakpoint
CREATE FUNCTION "dosvit_protect_notification_suppression_identity"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
	IF
		OLD."id" IS DISTINCT FROM NEW."id"
		OR OLD."recipient_email" IS DISTINCT FROM NEW."recipient_email"
		OR OLD."feature_key" IS DISTINCT FROM NEW."feature_key"
		OR OLD."template_key" IS DISTINCT FROM NEW."template_key"
		OR OLD."reason_code" IS DISTINCT FROM NEW."reason_code"
		OR OLD."created_at" IS DISTINCT FROM NEW."created_at"
		OR (OLD."lifted_at" IS NOT NULL AND NEW."lifted_at" IS DISTINCT FROM OLD."lifted_at")
	THEN
		RAISE EXCEPTION 'notification suppression identity is immutable'
			USING ERRCODE = '55000';
	END IF;
	RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "notification_suppressions_immutable_identity"
BEFORE UPDATE ON "notification_suppressions"
FOR EACH ROW
EXECUTE FUNCTION "dosvit_protect_notification_suppression_identity"();
