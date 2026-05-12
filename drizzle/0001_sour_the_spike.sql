CREATE TABLE "budget_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ledger_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_name" text NOT NULL,
	"account_type" text NOT NULL,
	"balance_native" numeric(18, 2),
	"credit_limit" numeric(18, 2),
	"available_credit" numeric(18, 2),
	"usd_equivalent" numeric(14, 2) NOT NULL,
	"owner_label" text,
	"notes" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "robux_budget_alloc" numeric(18, 2);--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "usd_budget_sheet" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "budgets_total_usd_sheet" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "budget_source_sheet" text;