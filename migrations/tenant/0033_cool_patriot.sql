CREATE TYPE "public"."enterprise_asset_role" AS ENUM('main-image', 'gallery', 'attachment');--> statement-breakpoint
CREATE TABLE "enterprise_assets" (
	"id" uuid PRIMARY KEY NOT NULL,
	"enterprise_id" uuid NOT NULL,
	"object_id" uuid NOT NULL,
	"role" "enterprise_asset_role" NOT NULL,
	"caption" text,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "enterprise_assets_nonnegative_sort_check" CHECK ("enterprise_assets"."sort_order" >= 0),
	CONSTRAINT "enterprise_assets_caption_check" CHECK ("enterprise_assets"."caption" is null or length(btrim("enterprise_assets"."caption")) > 0)
);
--> statement-breakpoint
CREATE TABLE "enterprise_document_links" (
	"id" uuid PRIMARY KEY NOT NULL,
	"enterprise_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "enterprise_document_links_nonnegative_sort_check" CHECK ("enterprise_document_links"."sort_order" >= 0)
);
--> statement-breakpoint
CREATE TABLE "news_article_documents" (
	"article_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	CONSTRAINT "news_article_documents_primary" PRIMARY KEY("article_id","document_id")
);
--> statement-breakpoint
CREATE TABLE "news_article_gallery_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"article_id" uuid NOT NULL,
	"object_id" uuid NOT NULL,
	"caption" varchar(300),
	"sort_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "news_article_gallery_caption_check" CHECK ("news_article_gallery_items"."caption" is null or (length(btrim("news_article_gallery_items"."caption")) > 0 and "news_article_gallery_items"."caption" = btrim("news_article_gallery_items"."caption"))),
	CONSTRAINT "news_article_gallery_sort_check" CHECK ("news_article_gallery_items"."sort_order" >= 0)
);
--> statement-breakpoint
ALTER TABLE "news_articles" ADD COLUMN "cover_object_id" uuid;--> statement-breakpoint
ALTER TABLE "enterprise_assets" ADD CONSTRAINT "enterprise_assets_enterprise_id_enterprises_id_fk" FOREIGN KEY ("enterprise_id") REFERENCES "public"."enterprises"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "enterprise_assets" ADD CONSTRAINT "enterprise_assets_object_id_stored_objects_id_fk" FOREIGN KEY ("object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "enterprise_document_links" ADD CONSTRAINT "enterprise_document_links_enterprise_id_enterprises_id_fk" FOREIGN KEY ("enterprise_id") REFERENCES "public"."enterprises"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "news_article_documents" ADD CONSTRAINT "news_article_documents_article_id_news_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."news_articles"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "news_article_documents" ADD CONSTRAINT "news_article_documents_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "news_article_gallery_items" ADD CONSTRAINT "news_article_gallery_items_article_id_news_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."news_articles"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "news_article_gallery_items" ADD CONSTRAINT "news_article_gallery_items_object_id_stored_objects_id_fk" FOREIGN KEY ("object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "enterprise_assets_order_index" ON "enterprise_assets" USING btree ("enterprise_id","role","sort_order","id");--> statement-breakpoint
CREATE UNIQUE INDEX "enterprise_assets_main_image_unique" ON "enterprise_assets" USING btree ("enterprise_id") WHERE "enterprise_assets"."role" = 'main-image';--> statement-breakpoint
CREATE UNIQUE INDEX "enterprise_document_links_unique" ON "enterprise_document_links" USING btree ("enterprise_id","document_id");--> statement-breakpoint
CREATE INDEX "enterprise_document_links_order_index" ON "enterprise_document_links" USING btree ("enterprise_id","sort_order","id");--> statement-breakpoint
CREATE INDEX "news_article_documents_document_index" ON "news_article_documents" USING btree ("document_id","article_id");--> statement-breakpoint
CREATE UNIQUE INDEX "news_article_gallery_order_unique" ON "news_article_gallery_items" USING btree ("article_id","sort_order");--> statement-breakpoint
CREATE UNIQUE INDEX "news_article_gallery_object_unique" ON "news_article_gallery_items" USING btree ("article_id","object_id");--> statement-breakpoint
CREATE INDEX "news_article_gallery_object_index" ON "news_article_gallery_items" USING btree ("object_id","article_id");--> statement-breakpoint
ALTER TABLE "news_articles" ADD CONSTRAINT "news_articles_cover_object_id_stored_objects_id_fk" FOREIGN KEY ("cover_object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;