-- Ledger account for PartnerStudio cap payouts + demo-fund KPI (must match payments.method when using this pool).
INSERT INTO "ledger_accounts" ("account_name", "account_type", "balance_native", "usd_equivalent", "notes", "sort_order")
SELECT
  'Maple Demo Fund',
  'USD',
  NULL,
  '1000.00',
  'Paired with demo partner studio cap. Set budget_settings.partner_cap_paid_source_account to this exact name for demo-fund-only KPI totals.',
  0
WHERE NOT EXISTS (SELECT 1 FROM "ledger_accounts" WHERE "account_name" = 'Maple Demo Fund');

-- Default demo-fund KPI source only when unset (does not overwrite custom values).
INSERT INTO "budget_settings" ("key", "value", "updated_at")
SELECT 'partner_cap_paid_source_account', 'Maple Demo Fund', now()
WHERE NOT EXISTS (SELECT 1 FROM "budget_settings" WHERE "key" = 'partner_cap_paid_source_account');
