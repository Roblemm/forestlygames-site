import {AppRouterContext,type AppRouterInstance} from "next/dist/shared/lib/app-router-context.shared-runtime";
import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { OverheadPanel } from "./OverheadPanel";
import type { OverheadDashboardData } from "@/lib/budget/overhead";

const data: OverheadDashboardData = {
  today: "2026-10-20", projects: [{ id: "overhead", name: "Overhead costs", studioName: "Forestly" }], payments: [],
  commitments: [{ id: "codex", projectId: "overhead", projectName: "Overhead costs", studioName: "Forestly", label: "Codex", amount: "200.00", paid: "0", pending: "0", status: "APPROVED", dueDate: null, currency: "USD" }],
  schedules: [{ id: "schedule", projectId: "overhead", commitmentId: "codex", name: "Codex", amount: "200.00", currency: "USD", cadence: "monthly", startsOn: "2026-09-25", endsOn: null, active: true, sourceEvidence: "Confirmed subscription", notes: null, updatedAt: "2026-10-20T00:00:00Z", updatedBy: "Owner" }],
};

test("undated open costs remain visible while ambiguous projections are unavailable and excluded", () => {
  const html = renderToStaticMarkup(<AppRouterContext.Provider value={{push(){}} as unknown as AppRouterInstance}><OverheadPanel data={data} /></AppRouterContext.Provider>);
  assert.match(html, /200\.00 USD/);
  assert.match(html, /Included above, without a due date/);
  assert.match(html, /Unavailable/);
  assert.match(html, /Their unavailable estimates are excluded/);
  assert.match(html, /planning only/);
  assert.match(html, /This month/);
  assert.match(html, /12 months/);
  assert.doesNotMatch(html, /NaN|fixed budget remaining/);
});

test("native overhead currencies remain separate and missing ledger amounts are not invented", () => {
  const html = renderToStaticMarkup(<AppRouterContext.Provider value={{push(){}} as unknown as AppRouterInstance}><OverheadPanel data={{ ...data, commitments: [], schedules: [{ ...data.schedules[0], currency: "ROBUX", amount: "500.00", commitmentId: null }] }} /></AppRouterContext.Provider>);
  assert.match(html, /500\.00 ROBUX/);
  assert.match(html, /No open overhead commitments/);
  assert.match(html, /No recorded payments in this horizon/);
  assert.doesNotMatch(html, /\$500|500\.00 USD/);
});
