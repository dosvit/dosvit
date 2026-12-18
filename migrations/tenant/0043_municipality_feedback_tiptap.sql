ALTER TABLE "municipality_feedback" DROP CONSTRAINT "municipality_feedback_comment_size_check";--> statement-breakpoint
ALTER TABLE "municipality_feedback" ALTER COLUMN "staff_comment" SET DATA TYPE jsonb USING (
	CASE
		WHEN btrim("staff_comment") = '' THEN jsonb_build_object(
			'type', 'doc',
			'content', jsonb_build_array(jsonb_build_object('type', 'paragraph'))
		)
		ELSE jsonb_build_object(
			'type', 'doc',
			'content', jsonb_build_array(
				jsonb_build_object(
					'type', 'paragraph',
					'content', jsonb_build_array(
						jsonb_build_object('type', 'text', 'text', "staff_comment")
					)
				)
			)
		)
	END
);--> statement-breakpoint
ALTER TABLE "municipality_feedback" ADD CONSTRAINT "municipality_feedback_comment_document_check" CHECK (jsonb_typeof("municipality_feedback"."staff_comment") = 'object');
