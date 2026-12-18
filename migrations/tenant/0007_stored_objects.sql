CREATE TYPE "public"."stored_object_state" AS ENUM('pending', 'ready', 'retired', 'deleted');--> statement-breakpoint
CREATE TABLE "stored_objects" (
	"id" uuid PRIMARY KEY NOT NULL,
	"municipality_id" uuid NOT NULL,
	"owner_feature" varchar(63) NOT NULL,
	"object_key" text NOT NULL,
	"original_name" varchar(1024) NOT NULL,
	"media_type" varchar(255) NOT NULL,
	"size_bytes" bigint NOT NULL,
	"sha256" varchar(64) NOT NULL,
	"state" "stored_object_state" NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"ready_at" timestamp with time zone,
	"retired_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "stored_objects_owner_feature_check" CHECK ("stored_objects"."owner_feature" ~ '^[a-z][a-z0-9-]{0,62}$'),
	CONSTRAINT "stored_objects_object_key_check" CHECK (length("stored_objects"."object_key") <= 1024
        and "stored_objects"."object_key" ~ (
          '^originals/' || "stored_objects"."municipality_id"::text || '/' ||
          "stored_objects"."owner_feature" || '/' || "stored_objects"."id"::text ||
          '\.[a-z0-9]{1,10}$'
        )),
	CONSTRAINT "stored_objects_original_name_check" CHECK (length(btrim("stored_objects"."original_name")) > 0),
	CONSTRAINT "stored_objects_media_type_check" CHECK ("stored_objects"."media_type" ~* '^[a-z0-9!#$&^_.+-]+/[a-z0-9!#$&^_.+-]+$'),
	CONSTRAINT "stored_objects_size_bytes_check" CHECK ("stored_objects"."size_bytes" between 0 and 9007199254740991),
	CONSTRAINT "stored_objects_sha256_check" CHECK ("stored_objects"."sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "stored_objects_lifecycle_check" CHECK ((
        ("stored_objects"."state" = 'pending' and
          "stored_objects"."ready_at" is null and
          "stored_objects"."retired_at" is null and
          "stored_objects"."deleted_at" is null)
        or
        ("stored_objects"."state" = 'ready' and
          "stored_objects"."ready_at" is not null and
          "stored_objects"."retired_at" is null and
          "stored_objects"."deleted_at" is null)
        or
        ("stored_objects"."state" = 'retired' and
          "stored_objects"."ready_at" is not null and
          "stored_objects"."retired_at" is not null and
          "stored_objects"."deleted_at" is null)
        or
        ("stored_objects"."state" = 'deleted' and
          "stored_objects"."ready_at" is not null and
          "stored_objects"."retired_at" is not null and
          "stored_objects"."deleted_at" is not null)
      )),
	CONSTRAINT "stored_objects_lifecycle_order_check" CHECK (("stored_objects"."ready_at" is null or "stored_objects"."ready_at" >= "stored_objects"."created_at")
        and ("stored_objects"."retired_at" is null or "stored_objects"."retired_at" >= "stored_objects"."ready_at")
        and ("stored_objects"."deleted_at" is null or "stored_objects"."deleted_at" >= "stored_objects"."retired_at"))
);
--> statement-breakpoint
ALTER TABLE "stored_objects" ADD CONSTRAINT "stored_objects_municipality_identity_fk" FOREIGN KEY ("municipality_id") REFERENCES "public"."dosvit_tenant_identity"("municipality_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "stored_objects_object_key_unique" ON "stored_objects" USING btree ("object_key");--> statement-breakpoint
CREATE INDEX "stored_objects_owner_state_index" ON "stored_objects" USING btree ("owner_feature","state","id");--> statement-breakpoint
CREATE FUNCTION "enforce_stored_object_update"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
	IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
		RAISE EXCEPTION 'stored object creation timestamp is immutable'
			USING ERRCODE = '23514',
				CONSTRAINT = 'stored_objects_created_at_immutable';
	END IF;

	IF NEW.object_key IS DISTINCT FROM OLD.object_key THEN
		RAISE EXCEPTION 'stored object key is immutable'
			USING ERRCODE = '23514',
				CONSTRAINT = 'stored_objects_object_key_immutable';
	END IF;

	IF NEW.state IS DISTINCT FROM OLD.state AND NOT (
		(OLD.state = 'pending' AND NEW.state = 'ready')
		OR (OLD.state = 'ready' AND NEW.state = 'retired')
		OR (OLD.state = 'retired' AND NEW.state = 'deleted')
	) THEN
		RAISE EXCEPTION 'stored object lifecycle transition is invalid'
			USING ERRCODE = '23514',
				CONSTRAINT = 'stored_objects_state_transition';
	END IF;

	IF OLD.ready_at IS NOT NULL AND NEW.ready_at IS DISTINCT FROM OLD.ready_at THEN
		RAISE EXCEPTION 'stored object ready timestamp is immutable'
			USING ERRCODE = '23514',
				CONSTRAINT = 'stored_objects_ready_at_immutable';
	END IF;

	IF OLD.retired_at IS NOT NULL AND NEW.retired_at IS DISTINCT FROM OLD.retired_at THEN
		RAISE EXCEPTION 'stored object retired timestamp is immutable'
			USING ERRCODE = '23514',
				CONSTRAINT = 'stored_objects_retired_at_immutable';
	END IF;

	IF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS DISTINCT FROM OLD.deleted_at THEN
		RAISE EXCEPTION 'stored object deleted timestamp is immutable'
			USING ERRCODE = '23514',
				CONSTRAINT = 'stored_objects_deleted_at_immutable';
	END IF;

	IF OLD.state <> 'pending' AND (
		NEW.owner_feature IS DISTINCT FROM OLD.owner_feature
		OR NEW.original_name IS DISTINCT FROM OLD.original_name
		OR NEW.media_type IS DISTINCT FROM OLD.media_type
		OR NEW.size_bytes IS DISTINCT FROM OLD.size_bytes
		OR NEW.sha256 IS DISTINCT FROM OLD.sha256
	) THEN
		RAISE EXCEPTION 'ready stored object metadata is immutable'
			USING ERRCODE = '23514',
				CONSTRAINT = 'stored_objects_ready_metadata_immutable';
	END IF;

	RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "stored_objects_enforce_update"
BEFORE UPDATE ON "stored_objects"
FOR EACH ROW
EXECUTE FUNCTION "enforce_stored_object_update"();
