CREATE TABLE "platform_audit_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"municipality_id" uuid NOT NULL,
	"actor_id" uuid NOT NULL,
	"actor_subject" varchar(255) NOT NULL,
	"actor_organization_id" varchar(80) NOT NULL,
	"actor_display_name" text,
	"request_id" varchar(128) NOT NULL,
	"action" varchar(120) NOT NULL,
	"target_feature_key" varchar(80) NOT NULL,
	"details" jsonb NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "municipality_features" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "platform_audit_events" ADD CONSTRAINT "platform_audit_events_municipality_id_municipalities_id_fk" FOREIGN KEY ("municipality_id") REFERENCES "public"."municipalities"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "platform_audit_events_municipality_index" ON "platform_audit_events" USING btree ("municipality_id","occurred_at");--> statement-breakpoint
CREATE INDEX "platform_audit_events_request_index" ON "platform_audit_events" USING btree ("request_id");--> statement-breakpoint
CREATE FUNCTION "dosvit_reject_platform_audit_event_mutation"()
RETURNS trigger AS $$
BEGIN
	RAISE EXCEPTION 'platform audit events are append-only';
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint
CREATE TRIGGER "platform_audit_events_no_update_or_delete"
BEFORE UPDATE OR DELETE ON "platform_audit_events"
FOR EACH ROW
EXECUTE FUNCTION "dosvit_reject_platform_audit_event_mutation"();--> statement-breakpoint
CREATE TRIGGER "platform_audit_events_no_truncate"
BEFORE TRUNCATE ON "platform_audit_events"
FOR EACH STATEMENT
EXECUTE FUNCTION "dosvit_reject_platform_audit_event_mutation"();
