import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";

import { AdvertisingPanel } from "./AdvertisingPanel";
import { ProjectAdvertisingCosts } from "./ProjectAdvertisingCosts";
import type { AdvertisingDashboardData } from "@/lib/budget/advertising";

test("advertising uses one report view and keeps ad credits separate from USD", () => {
  const game = {
    sourceAccountId: "account", universeId: "123", label: "Test game", projectId: null, projectName: null,
    studioId: null, studioName: null, historicalAmount: null, sinceResetAmount: null, fundingLabel: "Unknown",
  };
  const data: AdvertisingDashboardData = {
    budgets: [], baseline: null, studios: [], projects: [], postResetPayments: [], expenses: [], sourceVarianceNote: "Views overlap.",
    games: [
      { ...game, reportView: "Default", amount: "20.00", currency: "USD" },
      { ...game, reportView: "Default", amount: "7.00", currency: "Ad Credit" },
      { ...game, reportView: "AllUsers", amount: "999.00", currency: "USD" },
    ],
  };
  const router = { refresh() {} } as AppRouterInstance;
  const html = renderToStaticMarkup(<AppRouterContext.Provider value={router}><AdvertisingPanel data={data} /></AppRouterContext.Provider>);
  assert.match(html, /20\.00 USD/);
  assert.match(html, /7\.00 Ad Credit/);
  assert.doesNotMatch(html, /999\.00|1,019\.00|27\.00/);
  assert.match(html, /excluded from existing budget totals/);
  assert.match(html, /Unknown/);
  assert.match(html, /No agreed funding baseline/);
  assert.doesNotMatch(html, /NaN|Invalid Date/);
});

test("project advertising shows available evidence without combining report views or exposing the owner ledger link", () => {
  const game = { sourceAccountId: "account", universeId: "123", label: "Test game", projectId: "project", projectName: "Test game", studioId: "studio", studioName: "Studio", historicalAmount: null, sinceResetAmount: null, fundingLabel: "Unknown", currency: "USD" as const };
  const individual = { ...game, reportView: "AllUsers" as const, amount: "9.00" };
  const ownerHtml = renderToStaticMarkup(<ProjectAdvertisingCosts rows={[individual]} canViewLedger />);
  assert.match(ownerHtml, /9\.00 USD/);
  assert.match(ownerHtml, /Individual All users report/);
  assert.match(ownerHtml, /href="\/admin\/advertising"/);
  const scopedHtml = renderToStaticMarkup(<ProjectAdvertisingCosts rows={[individual, { ...game, reportView: "Default", amount: "5.00" }]} canViewLedger={false} />);
  assert.match(scopedHtml, /5\.00 USD/);
  assert.doesNotMatch(scopedHtml, /9\.00 USD|href="\/admin\/advertising"/);
  assert.match(scopedHtml, /—/);
});
