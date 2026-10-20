import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { GmgFundingPanel } from "./GmgFundingPanel";
import { GmgKpiVisualBoard } from "./GmgKpiVisualBoard";
import type { GmgFunding } from "@/lib/budget/funding";

function panel(funding: GmgFunding) {
  return renderToStaticMarkup(<AppRouterContext.Provider value={{refresh(){}} as AppRouterInstance}><GmgFundingPanel funding={funding}/></AppRouterContext.Provider>);
}
const sample = {promisedAmount:"1590.00",receivedAmount:"0.00",outstandingAmount:"1590.00",notes:"Carry-forward confirmed by owner",source:"Owner",fundingReceivedTotal:null,revision:null} as GmgFunding;

test("unverified old funding is not presented as zero, $3000 lifetime receipts, or available promise cash", () => {
  const html=panel(sample);
  assert.match(html,/Total budget · Funded/);
  assert.match(html,/Needs confirmation/);
  assert.match(html,/recent \$3,000 was received in full/);
  assert.match(html,/\$1,590\.00/);
  assert.match(html,/still expected/);
  assert.match(html,/Kept outside the funded budget until received/);
  assert.match(html,/Update Coffee promise/);
});

test("confirmed reset funding and outstanding promise are distinct", () => {
  const html=panel({...sample,fundingReceivedTotal:"6500.00",receivedAmount:"100.00",outstandingAmount:"1490.00"});
  assert.match(html,/\$6,500\.00/);
  assert.match(html,/\$1,490\.00/);
  assert.match(html,/\$100\.00 received of \$1,590\.00/);
  assert.doesNotMatch(html,/Needs confirmation|\$8,090/);
});

test("funded budget bank check subtracts paid once and includes unpaid bills, plans and free cash", () => {
  const html=renderToStaticMarkup(<GmgKpiVisualBoard fundingReceivedVerified cap={7584.06} categories={[{label:"Work",paid:6379.99,approved:730,planned:225,total:7334.99}]} remainingGameReservations={170} coffeePaidSoFar={0} budgetedGamesUsd={0} unallocatedToGames={0} leftAfterCoffeePayouts={0} leftAfterProjectBudgets={0} leftAfterDetailedCommitments={0} paidAllSourcesSoFar={6379.99} coffeePaidSourceConfigured={false} approvedUnpaid={730} plannedUnpaid={225} overpaid={0}/>);
  assert.match(html,/Bank balance check/);
  assert.match(html,/\$1,204\.07/);
  assert.match(html,/\$730/);
  assert.match(html,/\$395/);
  assert.match(html,/\$79\.07/);
  assert.doesNotMatch(html,/\$9,620|\$1,590/);
});

test("old budget comparisons cannot advertise verified available money", () => {
  const html=renderToStaticMarkup(<GmgKpiVisualBoard fundingReceivedVerified={false} cap={11210} categories={[{label:"Work",paid:6379.99,approved:730,planned:225,total:7334.99}]} remainingGameReservations={170} coffeePaidSoFar={0} budgetedGamesUsd={0} unallocatedToGames={0} leftAfterCoffeePayouts={0} leftAfterProjectBudgets={0} leftAfterDetailedCommitments={0} paidAllSourcesSoFar={6379.99} coffeePaidSourceConfigured={false} approvedUnpaid={730} plannedUnpaid={225} overpaid={0}/>);
  assert.match(html,/HISTORICAL BUDGET/);
  assert.match(html,/RECEIVED TOTAL UNVERIFIED/);
  assert.match(html,/under the historical limit/);
  assert.doesNotMatch(html,/ALL PLANS FIT/);
});
