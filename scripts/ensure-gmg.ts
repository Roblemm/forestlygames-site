/**
 * Ensure the GMG studio exists with a hard cap, plus Coffee's GMG Fund ledger + KPI setting. Safe to run repeatedly.
 * Usage: `npx tsx scripts/ensure-gmg.ts [cap]`  (default cap: 5000.00)
 */
import { loadEnvForCli } from "../src/server/env/load-env-for-cli";

loadEnvForCli();

import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { eq } from "drizzle-orm";

import * as schema from "../src/db/schema";
import {
  COFFEE_GMG_FUND_LEDGER_NAME,
  GMG_CAP_PAID_SOURCE_ACCOUNT_KEY,
} from "../src/lib/budget/coffee-gmg-fund";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL required");
  process.exit(1);
}

const capArg = process.argv[2];
const cap = capArg ? Number.parseFloat(capArg).toFixed(2) : "5000.00";

const db = drizzle(neon(url), { schema });

async function ensureCoffeeGmgFund(usdEquivalent: string) {
  const [ledger] = await db
    .select()
    .from(schema.ledgerAccounts)
    .where(eq(schema.ledgerAccounts.accountName, COFFEE_GMG_FUND_LEDGER_NAME))
    .limit(1);
  if (!ledger) {
    await db.insert(schema.ledgerAccounts).values({
      accountName: COFFEE_GMG_FUND_LEDGER_NAME,
      accountType: "USD",
      usdEquivalent: usdEquivalent,
      notes: "GMG payout pool; pair with studio hard cap. Used when payments.method matches for Coffee-only KPI.",
      sortOrder: 0,
    });
    console.log(`Created ledger account "${COFFEE_GMG_FUND_LEDGER_NAME}" (usd_equivalent=${usdEquivalent}).`);
  }

  const [setting] = await db
    .select()
    .from(schema.budgetSettings)
    .where(eq(schema.budgetSettings.key, GMG_CAP_PAID_SOURCE_ACCOUNT_KEY))
    .limit(1);
  if (!setting) {
    await db.insert(schema.budgetSettings).values({
      key: GMG_CAP_PAID_SOURCE_ACCOUNT_KEY,
      value: COFFEE_GMG_FUND_LEDGER_NAME,
    });
    console.log(`Set budget_settings.${GMG_CAP_PAID_SOURCE_ACCOUNT_KEY} → "${COFFEE_GMG_FUND_LEDGER_NAME}" (Coffee paid KPI).`);
  }
}

async function main() {
  const [existing] = await db.select().from(schema.studios).where(eq(schema.studios.slug, "gmg"));
  if (!existing) {
    await db.insert(schema.studios).values({
      slug: "gmg",
      name: "Get Mad Games",
      budgetPolicy: "hard_cap",
      overallCapAmount: cap,
      currency: "USD",
    });
    console.log(`Created GMG studio with hard cap of $${cap}.`);
    await ensureCoffeeGmgFund(cap);
    return;
  }
  if (existing.budgetPolicy !== "hard_cap" || existing.overallCapAmount == null) {
    const useCap = (existing.overallCapAmount ?? cap) as string;
    await db
      .update(schema.studios)
      .set({ budgetPolicy: "hard_cap", overallCapAmount: useCap })
      .where(eq(schema.studios.id, existing.id));
    console.log(`Updated GMG studio to hard_cap (cap=$${useCap}).`);
    await ensureCoffeeGmgFund(String(useCap));
    return;
  }
  console.log(`GMG studio already configured (cap=$${existing.overallCapAmount}).`);
  await ensureCoffeeGmgFund(String(existing.overallCapAmount));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
