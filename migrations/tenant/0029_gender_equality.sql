CREATE TABLE "gender_equality_sections" (
	"key" varchar(96) PRIMARY KEY NOT NULL,
	"body_json" jsonb NOT NULL,
	"body_html" text NOT NULL,
	"is_published" boolean NOT NULL,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "gender_equality_sections_body_check" CHECK (jsonb_typeof("gender_equality_sections"."body_json") = 'object'),
	CONSTRAINT "gender_equality_sections_html_size_check" CHECK (octet_length("gender_equality_sections"."body_html") <= 1000000),
	CONSTRAINT "gender_equality_sections_revision_check" CHECK ("gender_equality_sections"."revision" >= 1),
	CONSTRAINT "gender_equality_sections_key_check" CHECK ("gender_equality_sections"."key" in (
		'what-is-gender-equality',
		'ukrainian-legislation',
		'international-obligations',
		'gender-passport-of-the-community',
		'videos',
		'action-plan-to-improve-gender-equality',
		'gender-accessibility-audit',
		'european-charter-for-equality-between-women-and-men-in-the-life-of-local-communities',
		'government-support-for-citizens-initiatives-aimed-at-achieving-gender-equality',
		'useful-resources'
	))
);
--> statement-breakpoint
CREATE TABLE "gender_equality_settings" (
	"key" varchar(16) PRIMARY KEY NOT NULL,
	"news_tag_id" uuid,
	"documents_tag_id" uuid,
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "gender_equality_settings_singleton_check" CHECK ("gender_equality_settings"."key" = 'default'),
	CONSTRAINT "gender_equality_settings_revision_check" CHECK ("gender_equality_settings"."revision" >= 1)
);
--> statement-breakpoint
ALTER TABLE "gender_equality_settings" ADD CONSTRAINT "gender_equality_settings_news_tag_id_news_tags_id_fk" FOREIGN KEY ("news_tag_id") REFERENCES "public"."news_tags"("id") ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "gender_equality_settings" ADD CONSTRAINT "gender_equality_settings_documents_tag_id_document_tags_id_fk" FOREIGN KEY ("documents_tag_id") REFERENCES "public"."document_tags"("id") ON DELETE set null ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "gender_equality_sections_public_index" ON "gender_equality_sections" USING btree ("is_published","key");--> statement-breakpoint
INSERT INTO "gender_equality_sections" (
	"key",
	"body_json",
	"body_html",
	"is_published",
	"revision",
	"created_at",
	"updated_at"
)
SELECT
	section_key,
	'{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
	'<p></p>',
	false,
	1,
	statement_timestamp(),
	statement_timestamp()
FROM unnest(ARRAY[
	'what-is-gender-equality',
	'ukrainian-legislation',
	'international-obligations',
	'gender-passport-of-the-community',
	'videos',
	'action-plan-to-improve-gender-equality',
	'gender-accessibility-audit',
	'european-charter-for-equality-between-women-and-men-in-the-life-of-local-communities',
	'government-support-for-citizens-initiatives-aimed-at-achieving-gender-equality',
	'useful-resources'
]) AS sections(section_key);--> statement-breakpoint
INSERT INTO "gender_equality_settings" (
	"key",
	"news_tag_id",
	"documents_tag_id",
	"revision",
	"created_at",
	"updated_at"
) VALUES (
	'default',
	NULL,
	NULL,
	1,
	statement_timestamp(),
	statement_timestamp()
);
