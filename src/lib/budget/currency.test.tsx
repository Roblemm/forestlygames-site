import assert from "node:assert/strict";
import { after, test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { eq, sql } from "drizzle-orm";
import { commitments, payments } from "@/db/schema";
import { CommitmentAmountDisplay } from "@/components/admin/CommitmentAmountDisplay";
import { formatNativeMoney } from "@/lib/format-money";
import { amountToUsd, robuxToUsdRate } from "./currency";
import { amountToUsdSql, paymentAmountUsdSql } from "./currency-sql";
import { remainingCommitmentSql } from "./remaining-sql";
import { formatCommitmentListItem } from "@/server/discord/budget-commands";

const pg = new PGlite();
after(() => pg.close());

test("500 Robux stays 500 in the shared display and converts only the tooltip", () => {
  for (const currency of ["ROBUX", "Robux", " robux "]) {
    const markup = renderToStaticMarkup(<CommitmentAmountDisplay amount={500} currency={currency} robuxToUsd={0.0035} />);
    assert.match(markup, /R\$<\/span>500/);
    assert.match(markup, /USD equivalent: \$1.75/);
    assert.doesNotMatch(markup, /142,857/);
    assert.equal(formatNativeMoney(500, currency), "500 Robux");
  }
  assert.equal(formatNativeMoney(500, "USD"), "$500.00");
  assert.equal(amountToUsd(500, "ROBUX", 0.004), 2);
  assert.equal(amountToUsd(500, "USD", 0.004), 500);
  for (const rate of [undefined, null, "bad", 0, -1, Infinity, NaN]) {
    assert.equal(robuxToUsdRate(rate), 0.0035);
  }
});

test("Discord commitment rows label native Robux balances", () => {
  const text = formatCommitmentListItem({ id: "test", publicCode: null, projectName: "Game", personLabel: "Builder", amount: 500, paid: 100, pending: 50, remaining: 400, currency: "ROBUX", status: "APPROVED", agreementNeedsReview: false, dueDate: null });
  assert.match(text, /500 Robux/);
  assert.match(text, /Paid 100 Robux - Pending 50 Robux - Left 400 Robux/);
  assert.doesNotMatch(text, /\$/);
});

test("USD reports convert mixed currencies once while native balances remain unchanged", async () => {
  await pg.exec(`
    create table budget_settings(key text primary key, value text);
    insert into budget_settings values('robux_to_usd','0.0035');
    create table commitments(id uuid primary key, amount numeric, currency text, status text);
    create table payments(id uuid, commitment_id uuid, amount numeric, status text);
    insert into commitments values
      ('00000000-0000-0000-0000-000000000001',500,'Robux','APPROVED'),
      ('00000000-0000-0000-0000-000000000002',100,'USD','APPROVED');
    insert into payments values
      (gen_random_uuid(),'00000000-0000-0000-0000-000000000001',100,'Recorded'),
      (gen_random_uuid(),'00000000-0000-0000-0000-000000000001',50,'Pending'),
      (gen_random_uuid(),'00000000-0000-0000-0000-000000000002',25,'Recorded');
  `);
  const db = drizzle(pg);
  const balances = await db.select({
    native: commitments.amount,
    usd: sql<string>`${amountToUsdSql(sql`${commitments.amount}`, sql`${commitments.currency}`)}`,
    remainingUsd: sql<string>`${remainingCommitmentSql}`,
  }).from(commitments).orderBy(commitments.id);
  assert.deepEqual(balances.map(r => [Number(r.native), Number(r.usd), Number(r.remainingUsd)]), [[500, 1.75, 1.4], [100, 100, 75]]);
  const [totals] = await db.select({paidUsd: sql<string>`sum(${paymentAmountUsdSql})`})
    .from(payments).innerJoin(commitments, eq(payments.commitmentId, commitments.id)).where(eq(payments.status, "Recorded"));
  assert.equal(Number(totals.paidUsd), 25.35);
  // Custom and invalid settings affect USD equivalents, never native amounts.
  for (const [value, expected] of [["0.004", 2], ["bad", 1.75], ["0", 1.75], ["-1", 1.75]] as const) {
    await pg.query("update budget_settings set value=$1", [value]);
    const [row] = await db.select({usd: sql<string>`${amountToUsdSql(sql`${commitments.amount}`, sql`${commitments.currency}`)}`})
      .from(commitments).where(eq(commitments.id, "00000000-0000-0000-0000-000000000001"));
    assert.equal(Number(row.usd), expected);
  }
});
