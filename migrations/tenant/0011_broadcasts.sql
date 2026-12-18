CREATE TYPE "public"."broadcast_video_kind" AS ENUM('board_meeting', 'surveillance');--> statement-breakpoint
CREATE TYPE "public"."broadcast_video_state" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TABLE "broadcast_about_sections" (
	"kind" "broadcast_video_kind" PRIMARY KEY NOT NULL,
	"body_json" jsonb NOT NULL,
	"body_html" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "broadcast_about_sections_body_check" CHECK (jsonb_typeof("broadcast_about_sections"."body_json") = 'object'),
	CONSTRAINT "broadcast_about_sections_html_size_check" CHECK (octet_length("broadcast_about_sections"."body_html") <= 1000000)
);
--> statement-breakpoint
CREATE TABLE "broadcast_videos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"kind" "broadcast_video_kind" NOT NULL,
	"state" "broadcast_video_state" NOT NULL,
	"title" varchar(100) NOT NULL,
	"description" varchar(300),
	"duration_label" varchar(50),
	"youtube_video_id" varchar(11) NOT NULL,
	"event_at" timestamp with time zone NOT NULL,
	"session_id" uuid,
	"convocation_id" uuid,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "broadcast_videos_title_check" CHECK (length(btrim("broadcast_videos"."title")) > 0 and "broadcast_videos"."title" = btrim("broadcast_videos"."title")),
	CONSTRAINT "broadcast_videos_description_check" CHECK ("broadcast_videos"."description" is null or (length(btrim("broadcast_videos"."description")) > 0 and "broadcast_videos"."description" = btrim("broadcast_videos"."description"))),
	CONSTRAINT "broadcast_videos_duration_check" CHECK ("broadcast_videos"."duration_label" is null or (length(btrim("broadcast_videos"."duration_label")) > 0 and "broadcast_videos"."duration_label" = btrim("broadcast_videos"."duration_label"))),
	CONSTRAINT "broadcast_videos_youtube_id_check" CHECK ("broadcast_videos"."youtube_video_id" ~ '^[A-Za-z0-9_-]{11}$'),
	CONSTRAINT "broadcast_videos_governance_check" CHECK ("broadcast_videos"."kind" <> 'surveillance' or ("broadcast_videos"."session_id" is null and "broadcast_videos"."convocation_id" is null)),
	CONSTRAINT "broadcast_videos_archive_state_check" CHECK ((
        ("broadcast_videos"."state" = 'archived' and "broadcast_videos"."archived_at" is not null)
        or
        ("broadcast_videos"."state" <> 'archived' and "broadcast_videos"."archived_at" is null)
      ))
);
--> statement-breakpoint
ALTER TABLE "broadcast_videos" ADD CONSTRAINT "broadcast_videos_session_id_document_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."document_sessions"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "broadcast_videos" ADD CONSTRAINT "broadcast_videos_convocation_id_document_convocations_id_fk" FOREIGN KEY ("convocation_id") REFERENCES "public"."document_convocations"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "broadcast_videos_public_board_index" ON "broadcast_videos" USING btree ("state","event_at","id");--> statement-breakpoint
CREATE INDEX "broadcast_videos_public_surveillance_index" ON "broadcast_videos" USING btree ("state","created_at","id");--> statement-breakpoint
CREATE INDEX "broadcast_videos_admin_index" ON "broadcast_videos" USING btree ("state","updated_at","id");--> statement-breakpoint
CREATE INDEX "broadcast_videos_session_index" ON "broadcast_videos" USING btree ("session_id","id");--> statement-breakpoint
CREATE INDEX "broadcast_videos_convocation_index" ON "broadcast_videos" USING btree ("convocation_id","id");
