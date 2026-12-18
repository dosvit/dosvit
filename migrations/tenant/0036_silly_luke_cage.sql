CREATE TABLE "calendar_event_inline_images" (
	"event_id" uuid NOT NULL,
	"object_id" uuid NOT NULL,
	CONSTRAINT "calendar_event_inline_images_primary" PRIMARY KEY("event_id","object_id")
);
--> statement-breakpoint
ALTER TABLE "calendar_event_inline_images" ADD CONSTRAINT "calendar_event_inline_images_event_id_calendar_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."calendar_events"("id") ON DELETE cascade ON UPDATE restrict;--> statement-breakpoint
ALTER TABLE "calendar_event_inline_images" ADD CONSTRAINT "calendar_event_inline_images_object_id_stored_objects_id_fk" FOREIGN KEY ("object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE INDEX "calendar_event_inline_images_object_index" ON "calendar_event_inline_images" USING btree ("object_id","event_id");