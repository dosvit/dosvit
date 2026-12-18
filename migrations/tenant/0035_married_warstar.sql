CREATE TABLE "news_article_inline_images" (
	"article_id" uuid NOT NULL,
	"object_id" uuid NOT NULL,
	CONSTRAINT "news_article_inline_images_primary" PRIMARY KEY("article_id","object_id")
);
--> statement-breakpoint
ALTER TABLE "news_article_inline_images" ADD CONSTRAINT "news_article_inline_images_article_id_news_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."news_articles"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "news_article_inline_images" ADD CONSTRAINT "news_article_inline_images_object_id_stored_objects_id_fk" FOREIGN KEY ("object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "news_article_inline_images_object_index" ON "news_article_inline_images" USING btree ("object_id","article_id");