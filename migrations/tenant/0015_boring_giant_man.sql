CREATE TABLE "static_page_slug_redirects" (
	"old_slug" varchar(120) PRIMARY KEY NOT NULL,
	"page_id" uuid NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "static_page_slug_redirects_nonblank_slug_check" CHECK (length(btrim("static_page_slug_redirects"."old_slug")) > 0)
);
--> statement-breakpoint
ALTER TABLE "static_page_slug_redirects" ADD CONSTRAINT "static_page_slug_redirects_page_id_static_pages_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."static_pages"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "static_page_slug_redirects_page_index" ON "static_page_slug_redirects" USING btree ("page_id");