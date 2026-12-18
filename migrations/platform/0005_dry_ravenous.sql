ALTER TABLE "municipality_legacy_routes" ADD COLUMN "to_path" text;--> statement-breakpoint
UPDATE "municipality_legacy_routes"
SET "to_path" = CASE "feature_key"
  WHEN 'community-structure' THEN '/cc-structure'
  WHEN 'municipality-profile' THEN '/about'
  WHEN 'static-pages' THEN '/useful-info'
  ELSE '/' || "feature_key"
END;--> statement-breakpoint
ALTER TABLE "municipality_legacy_routes" ALTER COLUMN "to_path" SET NOT NULL;
