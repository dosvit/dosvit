CREATE TABLE "logto_membership_operations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"municipality_id" uuid NOT NULL,
	"organization_id" varchar(80) NOT NULL,
	"actor_id" uuid NOT NULL,
	"actor_subject" varchar(255) NOT NULL,
	"actor_organization_id" varchar(80) NOT NULL,
	"actor_display_name" text,
	"request_id" varchar(128) NOT NULL,
	"kind" varchar(40) NOT NULL,
	"status" varchar(20) NOT NULL,
	"desired_role" varchar(20),
	"invitation_expires_at" timestamp with time zone,
	"remote_target_id" varchar(200),
	"input_salt" varchar(64) NOT NULL,
	"input_digest" varchar(64) NOT NULL,
	"failure_code" varchar(80),
	"occurred_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "logto_membership_operations_kind_check" CHECK ("logto_membership_operations"."kind" in ('invite', 'update-role', 'remove-member', 'revoke-invitation', 'resend-invitation')),
	CONSTRAINT "logto_membership_operations_status_check" CHECK ("logto_membership_operations"."status" in ('pending', 'applied', 'rejected', 'ambiguous')),
	CONSTRAINT "logto_membership_operations_input_shape_check" CHECK ((
        ("logto_membership_operations"."kind" = 'invite' and "logto_membership_operations"."desired_role" is not null and "logto_membership_operations"."invitation_expires_at" is not null)
        or ("logto_membership_operations"."kind" = 'update-role' and "logto_membership_operations"."desired_role" is not null and "logto_membership_operations"."invitation_expires_at" is null)
        or ("logto_membership_operations"."kind" in ('remove-member', 'revoke-invitation', 'resend-invitation') and "logto_membership_operations"."desired_role" is null and "logto_membership_operations"."invitation_expires_at" is null)
      )),
	CONSTRAINT "logto_membership_operations_role_check" CHECK ("logto_membership_operations"."desired_role" is null or "logto_membership_operations"."desired_role" in ('member', 'manager', 'admin')),
	CONSTRAINT "logto_membership_operations_outcome_shape_check" CHECK ((
        ("logto_membership_operations"."status" = 'pending' and "logto_membership_operations"."failure_code" is null and "logto_membership_operations"."completed_at" is null)
        or ("logto_membership_operations"."status" = 'applied' and "logto_membership_operations"."failure_code" is null and "logto_membership_operations"."completed_at" is not null)
        or ("logto_membership_operations"."status" = 'rejected' and "logto_membership_operations"."failure_code" is not null and "logto_membership_operations"."completed_at" is not null)
        or ("logto_membership_operations"."status" = 'ambiguous' and "logto_membership_operations"."failure_code" is not null and "logto_membership_operations"."completed_at" is null)
      )),
	CONSTRAINT "logto_membership_operations_remote_target_check" CHECK ("logto_membership_operations"."remote_target_id" is null or "logto_membership_operations"."kind" = 'invite')
);
--> statement-breakpoint
ALTER TABLE "logto_membership_operations" ADD CONSTRAINT "logto_membership_operations_municipality_id_municipalities_id_fk" FOREIGN KEY ("municipality_id") REFERENCES "public"."municipalities"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "logto_membership_operations_municipality_status_index" ON "logto_membership_operations" USING btree ("municipality_id","status","updated_at");--> statement-breakpoint
CREATE INDEX "logto_membership_operations_request_index" ON "logto_membership_operations" USING btree ("request_id");