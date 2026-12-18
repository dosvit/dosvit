CREATE TYPE "public"."static_page_state" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TABLE "static_page_groups" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" varchar(120) NOT NULL,
	"title" varchar(200) NOT NULL,
	"menu_icon" varchar(80),
	"is_active" boolean NOT NULL,
	"sort" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "static_page_groups_nonnegative_sort_check" CHECK ("static_page_groups"."sort" >= 0),
	CONSTRAINT "static_page_groups_nonblank_title_check" CHECK (length(btrim("static_page_groups"."title")) > 0)
);
--> statement-breakpoint
CREATE TABLE "static_pages" (
	"id" uuid PRIMARY KEY NOT NULL,
	"group_id" uuid,
	"slug" varchar(120) NOT NULL,
	"title" varchar(200) NOT NULL,
	"body" jsonb NOT NULL,
	"body_html" text NOT NULL,
	"state" "static_page_state" NOT NULL,
	"published_at" timestamp with time zone,
	"in_menu" boolean NOT NULL,
	"menu_icon" varchar(80),
	"sort" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "static_pages_nonnegative_sort_check" CHECK ("static_pages"."sort" >= 0),
	CONSTRAINT "static_pages_nonblank_title_check" CHECK (length(btrim("static_pages"."title")) > 0)
);
--> statement-breakpoint
ALTER TABLE "static_pages" ADD CONSTRAINT "static_pages_group_id_static_page_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."static_page_groups"("id") ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "static_page_groups_slug_unique" ON "static_page_groups" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "static_page_groups_public_order_index" ON "static_page_groups" USING btree ("is_active","sort");--> statement-breakpoint
CREATE UNIQUE INDEX "static_pages_slug_unique" ON "static_pages" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "static_pages_publication_index" ON "static_pages" USING btree ("state","published_at","sort");--> statement-breakpoint
CREATE INDEX "static_pages_group_order_index" ON "static_pages" USING btree ("group_id","sort");--> statement-breakpoint
CREATE INDEX "static_pages_admin_title_index" ON "static_pages" USING btree ("title");