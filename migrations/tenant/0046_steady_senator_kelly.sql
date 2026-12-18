CREATE TABLE "open_budget_attachments" (
	"stored_object_id" uuid PRIMARY KEY NOT NULL,
	"sort" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "open_budget_attachments_sort_check" CHECK ("open_budget_attachments"."sort" between 0 and 9),
	CONSTRAINT "open_budget_attachments_timestamps_check" CHECK ("open_budget_attachments"."updated_at" >= "open_budget_attachments"."created_at")
);
--> statement-breakpoint
ALTER TABLE "open_budget_attachments" ADD CONSTRAINT "open_budget_attachments_stored_object_id_stored_objects_id_fk" FOREIGN KEY ("stored_object_id") REFERENCES "public"."stored_objects"("id") ON DELETE restrict ON UPDATE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX "open_budget_attachments_sort_unique" ON "open_budget_attachments" USING btree ("sort");