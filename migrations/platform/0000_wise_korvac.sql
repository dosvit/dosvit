CREATE TYPE "public"."tenant_database_status" AS ENUM('provisioning', 'ready', 'failed', 'disabled');--> statement-breakpoint
CREATE TABLE "municipalities" (
	"id" uuid PRIMARY KEY NOT NULL,
	"key" varchar(80) NOT NULL,
	"name" text NOT NULL,
	"short_name" text NOT NULL,
	"region_name" text NOT NULL,
	"timezone" varchar(80) NOT NULL,
	"theme" varchar(40) NOT NULL,
	"default_feature_key" varchar(80) NOT NULL,
	"logto_organization_id" varchar(80),
	"menu_enabled" boolean NOT NULL,
	"is_test" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "municipality_domains" (
	"id" uuid PRIMARY KEY NOT NULL,
	"municipality_id" uuid NOT NULL,
	"hostname" varchar(253) NOT NULL,
	"is_primary" boolean NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "municipality_features" (
	"municipality_id" uuid NOT NULL,
	"feature_key" varchar(80) NOT NULL,
	"enabled" boolean NOT NULL,
	"navigation_enabled" boolean NOT NULL,
	"navigation_order" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "municipality_features_primary_key" PRIMARY KEY("municipality_id","feature_key")
);
--> statement-breakpoint
CREATE TABLE "tenant_databases" (
	"municipality_id" uuid PRIMARY KEY NOT NULL,
	"cluster_key" varchar(80) NOT NULL,
	"database_name" varchar(63) NOT NULL,
	"database_owner" varchar(63) NOT NULL,
	"database_role" varchar(63) NOT NULL,
	"status" "tenant_database_status" NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "municipality_domains" ADD CONSTRAINT "municipality_domains_municipality_id_municipalities_id_fk" FOREIGN KEY ("municipality_id") REFERENCES "public"."municipalities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "municipality_features" ADD CONSTRAINT "municipality_features_municipality_id_municipalities_id_fk" FOREIGN KEY ("municipality_id") REFERENCES "public"."municipalities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tenant_databases" ADD CONSTRAINT "tenant_databases_municipality_id_municipalities_id_fk" FOREIGN KEY ("municipality_id") REFERENCES "public"."municipalities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "municipalities_key_unique" ON "municipalities" USING btree ("key");--> statement-breakpoint
CREATE UNIQUE INDEX "municipalities_logto_organization_id_unique" ON "municipalities" USING btree ("logto_organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "municipality_domains_hostname_unique" ON "municipality_domains" USING btree ("hostname");--> statement-breakpoint
CREATE UNIQUE INDEX "municipality_domains_one_primary_per_municipality" ON "municipality_domains" USING btree ("municipality_id") WHERE "municipality_domains"."is_primary";--> statement-breakpoint
CREATE UNIQUE INDEX "tenant_databases_cluster_database_unique" ON "tenant_databases" USING btree ("cluster_key","database_name");--> statement-breakpoint
CREATE UNIQUE INDEX "tenant_databases_cluster_owner_unique" ON "tenant_databases" USING btree ("cluster_key","database_owner");--> statement-breakpoint
CREATE UNIQUE INDEX "tenant_databases_cluster_role_unique" ON "tenant_databases" USING btree ("cluster_key","database_role");