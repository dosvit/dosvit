CREATE TYPE "public"."participation_budget_project_status" AS ENUM('participant', 'deleted', 'rejected', 'implementation', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."participation_budget_stage_key" AS ENUM('submission', 'review', 'voting', 'decision', 'implementation');--> statement-breakpoint
CREATE TABLE "participation_budget_projects" (
	"id" uuid PRIMARY KEY NOT NULL,
	"snapshot_key" varchar(16) NOT NULL,
	"code" varchar(100) NOT NULL,
	"name" varchar(500) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"category_name" varchar(200),
	"category_color" varchar(7),
	"status" "participation_budget_project_status" NOT NULL,
	"author_display_name" varchar(300),
	"budget" numeric(24, 2) NOT NULL,
	"external_url" varchar(2048) NOT NULL,
	"sort_order" integer NOT NULL,
	CONSTRAINT "participation_budget_projects_strings_check" CHECK (length(btrim("participation_budget_projects"."code")) between 1 and 100
        and "participation_budget_projects"."code" = btrim("participation_budget_projects"."code")
        and length(btrim("participation_budget_projects"."name")) between 1 and 500
        and "participation_budget_projects"."name" = btrim("participation_budget_projects"."name")
        and ("participation_budget_projects"."author_display_name" is null or (
          length(btrim("participation_budget_projects"."author_display_name")) between 1 and 300
          and "participation_budget_projects"."author_display_name" = btrim("participation_budget_projects"."author_display_name")
        ))),
	CONSTRAINT "participation_budget_projects_category_check" CHECK ((
        "participation_budget_projects"."category_name" is null and "participation_budget_projects"."category_color" is null
      ) or (
        "participation_budget_projects"."category_name" is not null
        and length(btrim("participation_budget_projects"."category_name")) between 1 and 200
        and "participation_budget_projects"."category_name" = btrim("participation_budget_projects"."category_name")
        and "participation_budget_projects"."category_color" ~ '^#[0-9A-Fa-f]{6}$'
      )),
	CONSTRAINT "participation_budget_projects_values_check" CHECK ("participation_budget_projects"."budget" >= 0 and "participation_budget_projects"."sort_order" between 0 and 3),
	CONSTRAINT "participation_budget_projects_url_check" CHECK (length("participation_budget_projects"."external_url") between 1 and 2048
        and "participation_budget_projects"."external_url" = btrim("participation_budget_projects"."external_url")
        and "participation_budget_projects"."external_url" ~ '^https://[^/?#@]+/')
);
--> statement-breakpoint
CREATE TABLE "participation_budget_settings" (
	"key" varchar(16) PRIMARY KEY NOT NULL,
	"provider_base_url" varchar(2048),
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "participation_budget_settings_singleton_check" CHECK ("participation_budget_settings"."key" = 'default'),
	CONSTRAINT "participation_budget_settings_url_check" CHECK ("participation_budget_settings"."provider_base_url" is null or (
        length("participation_budget_settings"."provider_base_url") between 1 and 2048
        and "participation_budget_settings"."provider_base_url" = btrim("participation_budget_settings"."provider_base_url")
        and "participation_budget_settings"."provider_base_url" ~ '^https://[^/?#@]+/$'
      )),
	CONSTRAINT "participation_budget_settings_revision_check" CHECK ("participation_budget_settings"."revision" >= 1),
	CONSTRAINT "participation_budget_settings_timestamps_check" CHECK ("participation_budget_settings"."updated_at" >= "participation_budget_settings"."created_at")
);
--> statement-breakpoint
CREATE TABLE "participation_budget_snapshots" (
	"key" varchar(16) PRIMARY KEY NOT NULL,
	"provider_base_url" varchar(2048) NOT NULL,
	"session_starts_at" timestamp with time zone,
	"projects_count" integer NOT NULL,
	"budget" numeric(24, 2) NOT NULL,
	"captured_at" timestamp with time zone NOT NULL,
	CONSTRAINT "participation_budget_snapshots_singleton_check" CHECK ("participation_budget_snapshots"."key" = 'current'),
	CONSTRAINT "participation_budget_snapshots_url_check" CHECK (length("participation_budget_snapshots"."provider_base_url") between 1 and 2048
        and "participation_budget_snapshots"."provider_base_url" = btrim("participation_budget_snapshots"."provider_base_url")
        and "participation_budget_snapshots"."provider_base_url" ~ '^https://[^/?#@]+/$'),
	CONSTRAINT "participation_budget_snapshots_counts_check" CHECK ("participation_budget_snapshots"."projects_count" >= 0 and "participation_budget_snapshots"."budget" >= 0)
);
--> statement-breakpoint
CREATE TABLE "participation_budget_stages" (
	"snapshot_key" varchar(16) NOT NULL,
	"key" "participation_budget_stage_key" NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"sort_order" integer NOT NULL,
	CONSTRAINT "participation_budget_stages_primary_key" PRIMARY KEY("snapshot_key","key"),
	CONSTRAINT "participation_budget_stages_order_check" CHECK ("participation_budget_stages"."sort_order" >= 0)
);
--> statement-breakpoint
ALTER TABLE "participation_budget_projects" ADD CONSTRAINT "participation_budget_projects_snapshot_key_participation_budget_snapshots_key_fk" FOREIGN KEY ("snapshot_key") REFERENCES "public"."participation_budget_snapshots"("key") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "participation_budget_stages" ADD CONSTRAINT "participation_budget_stages_snapshot_key_participation_budget_snapshots_key_fk" FOREIGN KEY ("snapshot_key") REFERENCES "public"."participation_budget_snapshots"("key") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "participation_budget_projects_order_index" ON "participation_budget_projects" USING btree ("snapshot_key","sort_order","id");--> statement-breakpoint
CREATE INDEX "participation_budget_stages_order_index" ON "participation_budget_stages" USING btree ("snapshot_key","sort_order","key");