CREATE TYPE "public"."audit_actor_type" AS ENUM('authenticated', 'system');--> statement-breakpoint
CREATE TABLE "audit_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"municipality_id" uuid NOT NULL,
	"actor_type" "audit_actor_type" NOT NULL,
	"actor_id" uuid,
	"actor_subject" varchar(255),
	"actor_organization_id" varchar(80),
	"actor_display_name" text,
	"system_actor" varchar(120),
	"request_id" varchar(128),
	"feature_key" varchar(80) NOT NULL,
	"action" varchar(120) NOT NULL,
	"target_type" varchar(120),
	"target_id" varchar(255),
	"details" jsonb NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone NOT NULL,
	CONSTRAINT "audit_events_actor_shape_check" CHECK ((
        (
          "audit_events"."actor_type" = 'authenticated'
          and "audit_events"."actor_id" is not null
          and "audit_events"."actor_subject" is not null
          and "audit_events"."actor_organization_id" is not null
          and "audit_events"."system_actor" is null
        )
        or
        (
          "audit_events"."actor_type" = 'system'
          and "audit_events"."actor_id" is null
          and "audit_events"."actor_subject" is null
          and "audit_events"."actor_organization_id" is null
          and "audit_events"."actor_display_name" is null
          and "audit_events"."system_actor" is not null
        )
      )),
	CONSTRAINT "audit_events_target_shape_check" CHECK ((
        ("audit_events"."target_type" is null and "audit_events"."target_id" is null)
        or
        ("audit_events"."target_type" is not null and "audit_events"."target_id" is not null)
      ))
);
--> statement-breakpoint
CREATE TABLE "tenant_actors" (
	"id" uuid PRIMARY KEY NOT NULL,
	"municipality_id" uuid NOT NULL,
	"logto_subject" varchar(255) NOT NULL,
	"logto_organization_id" varchar(80) NOT NULL,
	"display_name" text,
	"email" varchar(254),
	"phone" varchar(40),
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_municipality_id_dosvit_tenant_identity_municipality_id_fk" FOREIGN KEY ("municipality_id") REFERENCES "public"."dosvit_tenant_identity"("municipality_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "tenant_actors_audit_identity_unique" ON "tenant_actors" USING btree ("id","municipality_id","logto_organization_id","logto_subject");--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_actor_identity_fk" FOREIGN KEY ("actor_id","municipality_id","actor_organization_id","actor_subject") REFERENCES "public"."tenant_actors"("id","municipality_id","logto_organization_id","logto_subject") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "tenant_actors" ADD CONSTRAINT "tenant_actors_municipality_id_dosvit_tenant_identity_municipality_id_fk" FOREIGN KEY ("municipality_id") REFERENCES "public"."dosvit_tenant_identity"("municipality_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "audit_events_occurred_at_index" ON "audit_events" USING btree ("occurred_at");--> statement-breakpoint
CREATE INDEX "audit_events_actor_index" ON "audit_events" USING btree ("actor_id");--> statement-breakpoint
CREATE INDEX "audit_events_target_index" ON "audit_events" USING btree ("target_type","target_id","occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "tenant_actors_logto_identity_unique" ON "tenant_actors" USING btree ("municipality_id","logto_organization_id","logto_subject");--> statement-breakpoint
CREATE INDEX "tenant_actors_municipality_index" ON "tenant_actors" USING btree ("municipality_id");--> statement-breakpoint
CREATE FUNCTION "dosvit_protect_tenant_actor_identity"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
	IF TG_OP = 'DELETE' THEN
		RAISE EXCEPTION 'tenant actor identities cannot be deleted'
			USING ERRCODE = '55000';
	END IF;

	IF
		OLD."id" IS DISTINCT FROM NEW."id"
		OR OLD."municipality_id" IS DISTINCT FROM NEW."municipality_id"
		OR OLD."logto_subject" IS DISTINCT FROM NEW."logto_subject"
		OR OLD."logto_organization_id" IS DISTINCT FROM NEW."logto_organization_id"
	THEN
		RAISE EXCEPTION 'tenant actor identity keys cannot be changed'
			USING ERRCODE = '55000';
	END IF;

	RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "tenant_actors_stable_identity"
BEFORE UPDATE OF "id", "municipality_id", "logto_subject", "logto_organization_id"
OR DELETE ON "tenant_actors"
FOR EACH ROW
EXECUTE FUNCTION "dosvit_protect_tenant_actor_identity"();--> statement-breakpoint
CREATE FUNCTION "dosvit_reject_audit_event_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
	RAISE EXCEPTION 'audit events are append-only'
		USING ERRCODE = '55000';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "audit_events_no_update_or_delete"
BEFORE UPDATE OR DELETE ON "audit_events"
FOR EACH ROW
EXECUTE FUNCTION "dosvit_reject_audit_event_mutation"();--> statement-breakpoint
CREATE TRIGGER "audit_events_no_truncate"
BEFORE TRUNCATE ON "audit_events"
FOR EACH STATEMENT
EXECUTE FUNCTION "dosvit_reject_audit_event_mutation"();
