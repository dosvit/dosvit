CREATE TYPE "public"."document_file_role" AS ENUM('main', 'attachment');--> statement-breakpoint
CREATE TYPE "public"."document_lifecycle_state" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TABLE "document_archive_directories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"archive_id" uuid NOT NULL,
	"parent_id" uuid,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "document_archive_directories_archive_identity_unique" UNIQUE("id","archive_id"),
	CONSTRAINT "document_archive_directories_not_self_check" CHECK ("document_archive_directories"."parent_id" is null or "document_archive_directories"."parent_id" <> "document_archive_directories"."id"),
	CONSTRAINT "document_archive_directories_sort_check" CHECK ("document_archive_directories"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "document_archive_files" (
	"id" uuid PRIMARY KEY NOT NULL,
	"archive_id" uuid NOT NULL,
	"directory_id" uuid,
	"stored_object_id" uuid,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "document_archive_files_sort_check" CHECK ("document_archive_files"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "document_archives" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" varchar(160) NOT NULL,
	"title" varchar(400) NOT NULL,
	"year" integer,
	"state" "document_lifecycle_state" NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "document_archives_slug_check" CHECK ("document_archives"."slug" = lower(btrim("document_archives"."slug")) and "document_archives"."slug" ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'),
	CONSTRAINT "document_archives_title_check" CHECK (length(btrim("document_archives"."title")) > 0),
	CONSTRAINT "document_archives_year_check" CHECK ("document_archives"."year" is null or "document_archives"."year" between 1900 and 2200),
	CONSTRAINT "document_archives_sort_check" CHECK ("document_archives"."sort_order" >= 0),
	CONSTRAINT "document_archives_lifecycle_check" CHECK ((
        ("document_archives"."state" in ('draft', 'published') and "document_archives"."archived_at" is null)
        or
        ("document_archives"."state" = 'archived' and "document_archives"."archived_at" is not null)
      ))
);
--> statement-breakpoint
CREATE TABLE "document_attachments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"document_id" uuid NOT NULL,
	"stored_object_id" uuid,
	"role" "document_file_role" NOT NULL,
	"title" varchar(400),
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "document_attachments_title_check" CHECK ("document_attachments"."title" is null or length(btrim("document_attachments"."title")) > 0),
	CONSTRAINT "document_attachments_sort_check" CHECK ("document_attachments"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "document_statuses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" varchar(200) NOT NULL,
	"color" varchar(7),
	"is_active" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "document_statuses_title_check" CHECK (length(btrim("document_statuses"."title")) > 0),
	CONSTRAINT "document_statuses_color_check" CHECK ("document_statuses"."color" is null or "document_statuses"."color" ~ '^#[0-9a-f]{6}$')
);
--> statement-breakpoint
CREATE TABLE "document_categories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" varchar(200) NOT NULL,
	"sort_order" integer NOT NULL,
	"is_active" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "document_categories_title_check" CHECK (length(btrim("document_categories"."title")) > 0),
	CONSTRAINT "document_categories_sort_check" CHECK ("document_categories"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "document_convocations" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" varchar(200) NOT NULL,
	"sort_order" integer,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "document_convocations_title_check" CHECK (length(btrim("document_convocations"."title")) > 0),
	CONSTRAINT "document_convocations_sort_check" CHECK ("document_convocations"."sort_order" is null or "document_convocations"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "document_keyword_links" (
	"document_id" uuid NOT NULL,
	"keyword_id" uuid NOT NULL,
	CONSTRAINT "document_keyword_links_primary" PRIMARY KEY("document_id","keyword_id")
);
--> statement-breakpoint
CREATE TABLE "document_keywords" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" varchar(200) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "document_keywords_title_check" CHECK (length(btrim("document_keywords"."title")) > 0)
);
--> statement-breakpoint
CREATE TABLE "document_relations" (
	"source_document_id" uuid NOT NULL,
	"target_document_id" uuid NOT NULL,
	CONSTRAINT "document_relations_primary" PRIMARY KEY("source_document_id","target_document_id"),
	CONSTRAINT "document_relations_not_self_check" CHECK ("document_relations"."source_document_id" <> "document_relations"."target_document_id")
);
--> statement-breakpoint
CREATE TABLE "document_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"convocation_id" uuid,
	"title" varchar(200) NOT NULL,
	"sort_order" integer,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "document_sessions_title_check" CHECK (length(btrim("document_sessions"."title")) > 0),
	CONSTRAINT "document_sessions_sort_check" CHECK ("document_sessions"."sort_order" is null or "document_sessions"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "document_tag_links" (
	"document_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "document_tag_links_primary" PRIMARY KEY("document_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "document_tags" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" varchar(200) NOT NULL,
	"color" varchar(7),
	"is_active" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "document_tags_title_check" CHECK (length(btrim("document_tags"."title")) > 0),
	CONSTRAINT "document_tags_color_check" CHECK ("document_tags"."color" is null or "document_tags"."color" ~ '^#[0-9a-f]{6}$')
);
--> statement-breakpoint
CREATE TABLE "document_types" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" varchar(200) NOT NULL,
	"color" varchar(7),
	"sort_order" integer NOT NULL,
	"is_active" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "document_types_title_check" CHECK (length(btrim("document_types"."title")) > 0),
	CONSTRAINT "document_types_color_check" CHECK ("document_types"."color" is null or "document_types"."color" ~ '^#[0-9a-f]{6}$'),
	CONSTRAINT "document_types_sort_check" CHECK ("document_types"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"number" varchar(35),
	"title" varchar(400) NOT NULL,
	"state" "document_lifecycle_state" NOT NULL,
	"type_id" uuid NOT NULL,
	"business_status_id" uuid NOT NULL,
	"category_id" uuid,
	"session_id" uuid,
	"convocation_id" uuid,
	"responsible_unit_id" uuid,
	"publication_date" date NOT NULL,
	"accepted_on" date,
	"expires_on" date,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "documents_number_check" CHECK ("documents"."number" is null or length(btrim("documents"."number")) > 0),
	CONSTRAINT "documents_title_check" CHECK (length(btrim("documents"."title")) > 0),
	CONSTRAINT "documents_date_order_check" CHECK ("documents"."accepted_on" is null or "documents"."expires_on" is null or "documents"."expires_on" >= "documents"."accepted_on"),
	CONSTRAINT "documents_lifecycle_check" CHECK ((
        ("documents"."state" in ('draft', 'published') and "documents"."archived_at" is null)
        or
        ("documents"."state" = 'archived' and "documents"."archived_at" is not null)
      ))
);
--> statement-breakpoint
ALTER TABLE "document_archive_directories" ADD CONSTRAINT "document_archive_directories_archive_id_document_archives_id_fk" FOREIGN KEY ("archive_id") REFERENCES "public"."document_archives"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "document_archive_directories" ADD CONSTRAINT "document_archive_directories_parent_archive_fk" FOREIGN KEY ("parent_id","archive_id") REFERENCES "public"."document_archive_directories"("id","archive_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "document_archive_files" ADD CONSTRAINT "document_archive_files_archive_id_document_archives_id_fk" FOREIGN KEY ("archive_id") REFERENCES "public"."document_archives"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "document_archive_files" ADD CONSTRAINT "document_archive_files_stored_object_id_stored_objects_id_fk" FOREIGN KEY ("stored_object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "document_archive_files" ADD CONSTRAINT "document_archive_files_directory_archive_fk" FOREIGN KEY ("directory_id","archive_id") REFERENCES "public"."document_archive_directories"("id","archive_id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "document_attachments" ADD CONSTRAINT "document_attachments_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "document_attachments" ADD CONSTRAINT "document_attachments_stored_object_id_stored_objects_id_fk" FOREIGN KEY ("stored_object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "document_keyword_links" ADD CONSTRAINT "document_keyword_links_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "document_keyword_links" ADD CONSTRAINT "document_keyword_links_keyword_id_document_keywords_id_fk" FOREIGN KEY ("keyword_id") REFERENCES "public"."document_keywords"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "document_relations" ADD CONSTRAINT "document_relations_source_document_id_documents_id_fk" FOREIGN KEY ("source_document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "document_relations" ADD CONSTRAINT "document_relations_target_document_id_documents_id_fk" FOREIGN KEY ("target_document_id") REFERENCES "public"."documents"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "document_sessions" ADD CONSTRAINT "document_sessions_convocation_id_document_convocations_id_fk" FOREIGN KEY ("convocation_id") REFERENCES "public"."document_convocations"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "document_tag_links" ADD CONSTRAINT "document_tag_links_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "document_tag_links" ADD CONSTRAINT "document_tag_links_tag_id_document_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."document_tags"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_type_id_document_types_id_fk" FOREIGN KEY ("type_id") REFERENCES "public"."document_types"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_business_status_id_document_statuses_id_fk" FOREIGN KEY ("business_status_id") REFERENCES "public"."document_statuses"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_category_id_document_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."document_categories"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_session_id_document_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."document_sessions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_convocation_id_document_convocations_id_fk" FOREIGN KEY ("convocation_id") REFERENCES "public"."document_convocations"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_responsible_unit_id_community_structure_units_id_fk" FOREIGN KEY ("responsible_unit_id") REFERENCES "public"."community_structure_units"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "document_archive_directories_order_index" ON "document_archive_directories" USING btree ("archive_id","parent_id","sort_order","id");--> statement-breakpoint
CREATE UNIQUE INDEX "document_archive_files_object_unique" ON "document_archive_files" USING btree ("archive_id","stored_object_id") WHERE "document_archive_files"."stored_object_id" is not null;--> statement-breakpoint
CREATE INDEX "document_archive_files_order_index" ON "document_archive_files" USING btree ("archive_id","directory_id","sort_order","id");--> statement-breakpoint
CREATE UNIQUE INDEX "document_archives_slug_unique" ON "document_archives" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "document_archives_public_order_index" ON "document_archives" USING btree ("state","sort_order","id");--> statement-breakpoint
CREATE UNIQUE INDEX "document_attachments_one_main_unique" ON "document_attachments" USING btree ("document_id") WHERE "document_attachments"."role" = 'main';--> statement-breakpoint
CREATE UNIQUE INDEX "document_attachments_object_unique" ON "document_attachments" USING btree ("document_id","stored_object_id") WHERE "document_attachments"."stored_object_id" is not null;--> statement-breakpoint
CREATE INDEX "document_attachments_order_index" ON "document_attachments" USING btree ("document_id","role","sort_order","id");--> statement-breakpoint
CREATE INDEX "document_statuses_title_index" ON "document_statuses" USING btree ("title","id");--> statement-breakpoint
CREATE INDEX "document_categories_order_index" ON "document_categories" USING btree ("sort_order","title","id");--> statement-breakpoint
CREATE INDEX "document_convocations_order_index" ON "document_convocations" USING btree ("sort_order","title","id");--> statement-breakpoint
CREATE INDEX "document_keyword_links_keyword_index" ON "document_keyword_links" USING btree ("keyword_id","document_id");--> statement-breakpoint
CREATE INDEX "document_keywords_title_index" ON "document_keywords" USING btree ("title","id");--> statement-breakpoint
CREATE INDEX "document_relations_target_index" ON "document_relations" USING btree ("target_document_id","source_document_id");--> statement-breakpoint
CREATE INDEX "document_sessions_order_index" ON "document_sessions" USING btree ("convocation_id","sort_order","title","id");--> statement-breakpoint
CREATE INDEX "document_tag_links_tag_index" ON "document_tag_links" USING btree ("tag_id","document_id");--> statement-breakpoint
CREATE INDEX "document_tags_title_index" ON "document_tags" USING btree ("title","id");--> statement-breakpoint
CREATE INDEX "document_types_order_index" ON "document_types" USING btree ("sort_order","title","id");--> statement-breakpoint
CREATE INDEX "documents_public_order_index" ON "documents" USING btree ("state","publication_date","id");--> statement-breakpoint
CREATE INDEX "documents_type_filter_index" ON "documents" USING btree ("state","type_id","id");--> statement-breakpoint
CREATE INDEX "documents_status_filter_index" ON "documents" USING btree ("state","business_status_id","id");--> statement-breakpoint
CREATE INDEX "documents_category_filter_index" ON "documents" USING btree ("state","category_id","id");--> statement-breakpoint
CREATE INDEX "documents_session_filter_index" ON "documents" USING btree ("session_id","convocation_id","id");--> statement-breakpoint
CREATE INDEX "documents_responsible_unit_index" ON "documents" USING btree ("responsible_unit_id","id");--> statement-breakpoint
CREATE INDEX "documents_number_index" ON "documents" USING btree ("number","id");
