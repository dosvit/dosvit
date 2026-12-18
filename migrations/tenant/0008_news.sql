CREATE TYPE "public"."news_article_state" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TABLE "news_article_tags" (
	"article_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "news_article_tags_primary" PRIMARY KEY("article_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "news_articles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" varchar(160) NOT NULL,
	"title" varchar(300) NOT NULL,
	"teaser" varchar(600) NOT NULL,
	"category_id" uuid NOT NULL,
	"body" jsonb NOT NULL,
	"body_html" text NOT NULL,
	"state" "news_article_state" NOT NULL,
	"published_at" timestamp with time zone,
	"is_pinned" boolean NOT NULL,
	"is_highlighted" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "news_articles_slug_check" CHECK ("news_articles"."slug" = lower(btrim("news_articles"."slug")) and "news_articles"."slug" ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'),
	CONSTRAINT "news_articles_nonblank_title_check" CHECK (length(btrim("news_articles"."title")) > 0),
	CONSTRAINT "news_articles_nonblank_teaser_check" CHECK (length(btrim("news_articles"."teaser")) > 0),
	CONSTRAINT "news_articles_publication_check" CHECK ("news_articles"."state" <> 'published' or "news_articles"."published_at" is not null),
	CONSTRAINT "news_articles_editorial_flags_check" CHECK (not ("news_articles"."is_pinned" and "news_articles"."is_highlighted"))
);
--> statement-breakpoint
CREATE TABLE "news_categories" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" varchar(160) NOT NULL,
	"label" varchar(200) NOT NULL,
	"description" text,
	"color" varchar(7),
	"is_active" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "news_categories_slug_check" CHECK ("news_categories"."slug" = lower(btrim("news_categories"."slug")) and "news_categories"."slug" ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'),
	CONSTRAINT "news_categories_nonblank_label_check" CHECK (length(btrim("news_categories"."label")) > 0),
	CONSTRAINT "news_categories_color_check" CHECK ("news_categories"."color" is null or "news_categories"."color" ~ '^#[0-9a-f]{6}$')
);
--> statement-breakpoint
CREATE TABLE "news_tags" (
	"id" uuid PRIMARY KEY NOT NULL,
	"slug" varchar(160) NOT NULL,
	"label" varchar(200) NOT NULL,
	"color" varchar(7),
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "news_tags_slug_check" CHECK ("news_tags"."slug" = lower(btrim("news_tags"."slug")) and "news_tags"."slug" ~ '^[a-z0-9]+([-_][a-z0-9]+)*$'),
	CONSTRAINT "news_tags_nonblank_label_check" CHECK (length(btrim("news_tags"."label")) > 0),
	CONSTRAINT "news_tags_color_check" CHECK ("news_tags"."color" is null or "news_tags"."color" ~ '^#[0-9a-f]{6}$')
);
--> statement-breakpoint
ALTER TABLE "news_article_tags" ADD CONSTRAINT "news_article_tags_article_id_news_articles_id_fk" FOREIGN KEY ("article_id") REFERENCES "public"."news_articles"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "news_article_tags" ADD CONSTRAINT "news_article_tags_tag_id_news_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."news_tags"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "news_articles" ADD CONSTRAINT "news_articles_category_id_news_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."news_categories"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "news_article_tags_tag_index" ON "news_article_tags" USING btree ("tag_id","article_id");--> statement-breakpoint
CREATE UNIQUE INDEX "news_articles_slug_unique" ON "news_articles" USING btree ("slug");--> statement-breakpoint
CREATE UNIQUE INDEX "news_articles_one_pinned_unique" ON "news_articles" USING btree ("is_pinned") WHERE "news_articles"."is_pinned" = true;--> statement-breakpoint
CREATE INDEX "news_articles_publication_index" ON "news_articles" USING btree ("state","published_at","category_id");--> statement-breakpoint
CREATE INDEX "news_articles_admin_state_updated_index" ON "news_articles" USING btree ("state","updated_at");--> statement-breakpoint
CREATE INDEX "news_articles_category_index" ON "news_articles" USING btree ("category_id");--> statement-breakpoint
CREATE UNIQUE INDEX "news_categories_slug_unique" ON "news_categories" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "news_categories_public_index" ON "news_categories" USING btree ("is_active","label");--> statement-breakpoint
CREATE UNIQUE INDEX "news_tags_slug_unique" ON "news_tags" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "news_tags_label_index" ON "news_tags" USING btree ("label");
