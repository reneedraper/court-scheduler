CREATE TABLE "dev_codes" (
	"phone_e164" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "dev_codes" ENABLE ROW LEVEL SECURITY;