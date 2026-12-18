CREATE TABLE "static_page_documents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"page_id" uuid NOT NULL,
	"stored_object_id" uuid NOT NULL,
	"title" varchar(400),
	"sort" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "static_page_documents_nonnegative_sort_check" CHECK ("static_page_documents"."sort" >= 0),
	CONSTRAINT "static_page_documents_title_check" CHECK ("static_page_documents"."title" is null or length(btrim("static_page_documents"."title")) > 0)
);
--> statement-breakpoint
CREATE TABLE "static_page_gallery_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"page_id" uuid NOT NULL,
	"stored_object_id" uuid NOT NULL,
	"alt_text" varchar(400),
	"sort" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "static_page_gallery_items_nonnegative_sort_check" CHECK ("static_page_gallery_items"."sort" >= 0),
	CONSTRAINT "static_page_gallery_items_alt_text_check" CHECK ("static_page_gallery_items"."alt_text" is null or length(btrim("static_page_gallery_items"."alt_text")) > 0)
);
--> statement-breakpoint
ALTER TABLE "static_page_documents" ADD CONSTRAINT "static_page_documents_page_id_static_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."static_pages"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "static_page_documents" ADD CONSTRAINT "static_page_documents_stored_object_id_stored_objects_id_fk" FOREIGN KEY ("stored_object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "static_page_gallery_items" ADD CONSTRAINT "static_page_gallery_items_page_id_static_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."static_pages"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "static_page_gallery_items" ADD CONSTRAINT "static_page_gallery_items_stored_object_id_stored_objects_id_fk" FOREIGN KEY ("stored_object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "static_page_documents_object_unique" ON "static_page_documents" USING btree ("stored_object_id");--> statement-breakpoint
CREATE INDEX "static_page_documents_page_order_index" ON "static_page_documents" USING btree ("page_id","sort","id");--> statement-breakpoint
CREATE UNIQUE INDEX "static_page_gallery_items_object_unique" ON "static_page_gallery_items" USING btree ("stored_object_id");--> statement-breakpoint
CREATE INDEX "static_page_gallery_items_page_order_index" ON "static_page_gallery_items" USING btree ("page_id","sort","id");
