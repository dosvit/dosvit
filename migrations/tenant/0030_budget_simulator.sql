CREATE TABLE "budget_simulator_settings" (
	"key" varchar(16) PRIMARY KEY NOT NULL,
	"provider_path" varchar(50),
	"revision" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "budget_simulator_settings_singleton_check" CHECK ("budget_simulator_settings"."key" = 'default'),
	CONSTRAINT "budget_simulator_settings_provider_path_check" CHECK ("budget_simulator_settings"."provider_path" is null or "budget_simulator_settings"."provider_path" ~ '^[a-z0-9]([a-z0-9_-]{0,48}[a-z0-9])?$'),
	CONSTRAINT "budget_simulator_settings_revision_check" CHECK ("budget_simulator_settings"."revision" >= 1),
	CONSTRAINT "budget_simulator_settings_timestamps_check" CHECK ("budget_simulator_settings"."updated_at" >= "budget_simulator_settings"."created_at")
);
