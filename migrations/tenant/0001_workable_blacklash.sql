CREATE TABLE "dosvit_tenant_identity" (
	"municipality_id" uuid PRIMARY KEY NOT NULL,
	"database_name" varchar(63) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
