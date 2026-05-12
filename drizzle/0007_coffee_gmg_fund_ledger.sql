-- Ledger account for PartnerStudio cap payouts + Coffee-paid KPI (must match payments.method when using this pool).
INSERT INTO "ledger_accounts" ("account_name", "account_type", "balance_native", "usd_equivalent", "notes", "sort_order")
SELECT
  'Coffee''s PartnerStudio Fund',
  'USD',
  NULL,
  '10000.00',
  'Paired with PartnerStudio studio hard cap. Set budget_settings.gmg_cap_paid_source_account to this exact name for Coffee-only KPI totals.',
  0
WHERE NOT EXISTS (SELECT 1 FROM "ledger_accounts" WHERE "account_name" = 'Coffee''s PartnerStudio Fund');

-- Default Coffee KPI source only when unset (does not overwrite custom values).
INSERT INTO "budget_settings" ("key", "value", "updated_at")
SELECT 'gmg_cap_paid_source_account', 'Coffee''s PartnerStudio Fund', now()
WHERE NOT EXISTS (SELECT 1 FROM "budget_settings" WHERE "key" = 'gmg_cap_paid_source_account');
