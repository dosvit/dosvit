CREATE TYPE "public"."community_structure_elected_role" AS ENUM('community-head', 'deputy');--> statement-breakpoint
CREATE TYPE "public"."community_structure_office_status" AS ENUM('current', 'former');--> statement-breakpoint
CREATE TYPE "public"."community_structure_unit_kind" AS ENUM('person', 'department');--> statement-breakpoint
CREATE TYPE "public"."community_structure_unit_status" AS ENUM('active', 'inactive');--> statement-breakpoint
CREATE TABLE "community_structure_elected_terms" (
	"id" uuid PRIMARY KEY NOT NULL,
	"person_id" uuid NOT NULL,
	"role" "community_structure_elected_role" NOT NULL,
	"title" varchar(300) NOT NULL,
	"starts_on" date,
	"ends_on" date,
	"display_after_end" boolean NOT NULL,
	"convocation" varchar(120),
	"district_number" integer,
	"district_addresses" jsonb NOT NULL,
	"party_name" varchar(200),
	"commission_name" varchar(300),
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "community_structure_terms_date_order_check" CHECK ("community_structure_elected_terms"."starts_on" is null or "community_structure_elected_terms"."ends_on" is null or "community_structure_elected_terms"."ends_on" >= "community_structure_elected_terms"."starts_on"),
	CONSTRAINT "community_structure_terms_nonnegative_district_check" CHECK ("community_structure_elected_terms"."district_number" is null or "community_structure_elected_terms"."district_number" >= 0)
);
--> statement-breakpoint
CREATE TABLE "community_structure_units" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" varchar(120) NOT NULL,
	"kind" "community_structure_unit_kind" NOT NULL,
	"status" "community_structure_unit_status" NOT NULL,
	"display_in_structure" boolean NOT NULL,
	"sort_order" integer NOT NULL,
	"parent_id" uuid,
	"manager_id" uuid,
	"title" varchar(300),
	"description" text,
	"staff_label" varchar(200),
	"edrpou" varchar(8),
	"family_name" varchar(100),
	"given_name" varchar(100),
	"patronymic" varchar(100),
	"position" varchar(300),
	"office_status" "community_structure_office_status",
	"departed_on" date,
	"display_after_departure" boolean NOT NULL,
	"education" text,
	"birth_date" date,
	"show_birth_date" boolean NOT NULL,
	"activities" jsonb NOT NULL,
	"authorities" jsonb NOT NULL,
	"phones" jsonb NOT NULL,
	"emails" jsonb NOT NULL,
	"websites" jsonb NOT NULL,
	"address" text,
	"address_data" jsonb,
	"schedule" jsonb NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "community_structure_units_nonnegative_sort_check" CHECK ("community_structure_units"."sort_order" >= 0),
	CONSTRAINT "community_structure_units_not_own_parent_check" CHECK ("community_structure_units"."parent_id" is null or "community_structure_units"."parent_id" <> "community_structure_units"."id"),
	CONSTRAINT "community_structure_units_not_own_manager_check" CHECK ("community_structure_units"."manager_id" is null or "community_structure_units"."manager_id" <> "community_structure_units"."id"),
	CONSTRAINT "community_structure_units_kind_shape_check" CHECK ((
        (
          "community_structure_units"."kind" = 'department'
          and "community_structure_units"."title" is not null
          and length(btrim("community_structure_units"."title")) > 0
          and "community_structure_units"."family_name" is null
          and "community_structure_units"."given_name" is null
          and "community_structure_units"."position" is null
          and "community_structure_units"."office_status" is null
          and "community_structure_units"."departed_on" is null
        )
        or
        (
          "community_structure_units"."kind" = 'person'
          and "community_structure_units"."title" is null
          and "community_structure_units"."manager_id" is null
          and "community_structure_units"."family_name" is not null
          and length(btrim("community_structure_units"."family_name")) > 0
          and "community_structure_units"."given_name" is not null
          and length(btrim("community_structure_units"."given_name")) > 0
          and "community_structure_units"."position" is not null
          and length(btrim("community_structure_units"."position")) > 0
          and "community_structure_units"."office_status" is not null
        )
      )),
	CONSTRAINT "community_structure_units_edrpou_check" CHECK ("community_structure_units"."edrpou" is null or "community_structure_units"."edrpou" ~ '^[0-9]{8}$')
);
--> statement-breakpoint
ALTER TABLE "community_structure_elected_terms" ADD CONSTRAINT "community_structure_elected_terms_person_id_community_structure_units_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."community_structure_units"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "community_structure_units" ADD CONSTRAINT "community_structure_units_parent_id_community_structure_units_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."community_structure_units"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "community_structure_units" ADD CONSTRAINT "community_structure_units_manager_id_community_structure_units_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."community_structure_units"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "community_structure_terms_person_index" ON "community_structure_elected_terms" USING btree ("person_id","starts_on","ends_on");--> statement-breakpoint
CREATE INDEX "community_structure_terms_role_index" ON "community_structure_elected_terms" USING btree ("role","ends_on");--> statement-breakpoint
CREATE UNIQUE INDEX "community_structure_units_slug_unique" ON "community_structure_units" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "community_structure_units_public_tree_index" ON "community_structure_units" USING btree ("status","display_in_structure","parent_id","sort_order");--> statement-breakpoint
CREATE INDEX "community_structure_units_admin_kind_status_index" ON "community_structure_units" USING btree ("kind","status");