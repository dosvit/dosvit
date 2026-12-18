CREATE TYPE "public"."links_color_token" AS ENUM('GreyLight', 'GreyDark', 'PinkDark', 'RedLight', 'RedBright', 'RedSemi', 'Orange', 'Green', 'GreenLight', 'GreenSoft', 'GreenDark', 'BlueGreen', 'BrightBlue', 'BlueSemi', 'BlueLight', 'BlueDark', 'BrownLight', 'Blue', 'Brown', 'OrangeDark');--> statement-breakpoint
CREATE TABLE "links_external_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"label" varchar(191) NOT NULL,
	"url" varchar(2048) NOT NULL,
	"color_token" "links_color_token" NOT NULL,
	"is_active" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "links_external_links_public_order_index" ON "links_external_links" USING btree ("is_active","created_at","id");
