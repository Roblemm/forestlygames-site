import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { GmgFundingPanel } from "./GmgFundingPanel";
import { GmgKpiVisualBoard, type GmgKpiVisualProps } from "./GmgKpiVisualBoard";
import {FinancePageHeader} from "./FinancePageHeader";
import type { GmgFunding } from "@/lib/budget/funding";

function render(child:React.ReactNode){return renderToStaticMarkup(<AppRouterContext.Provider value={{refresh(){}} as AppRouterInstance}>{child}</AppRouterContext.Provider>);}
const sample:GmgFunding={promisedAmount:"1590.00",receivedAmount:"0.00",outstandingAmount:"1590.00",promiseItems:[{id:"reset",label:"Agreed reset carry-forward",promisedAmount:"1590.00",receivedAmount:"0.00",notes:"Historical funding position confirmed by owner"}],notes:"Carry-forward confirmed by owner",source:"Owner",fundingReceivedTotal:null,fundingReceivedVerifiedAt:null,reconciliation:null,revision:null};
const base:GmgKpiVisualProps={fundingReceivedVerified:true,cap:7584.06,categories:[{label:"Work",paid:6379.99,approved:730,planned:225,total:7334.99}],remainingGameReservations:170,coffeePaidSoFar:0,budgetedGamesUsd:0,unallocatedToGames:0,leftAfterCoffeePayouts:0,leftAfterProjectBudgets:0,leftAfterDetailedCommitments:0,paidAllSourcesSoFar:6379.99,coffeePaidSourceConfigured:false,approvedUnpaid:730,plannedUnpaid:225,overpaid:0};

test("settings distinguishes accounting baseline and an unreceived promise",()=>{
  const html=render(<GmgFundingPanel funding={sample}/>);
  assert.match(html,/Total funded budget/);
  assert.match(html,/Needs confirmation/);
  assert.match(html,/Unpaid promises are excluded/);
  assert.match(html,/\$1,590\.00/);
  assert.match(html,/Not available to spend yet/);
  assert.match(html,/Edit promised funding/);
});

test("dashboard has one spending decision and no competing budget-used cards",()=>{
  const html=render(<GmgKpiVisualBoard {...base} funding={{...sample,fundingReceivedTotal:"7584.06"}}/>);
  assert.equal((html.match(/aria-label="Spending decision"/g)??[]).length,1);
  assert.match(html,/Available for new spending/);
  assert.match(html,/role="status">\$79\.07/);
  assert.match(html,/Low cash buffer/);assert.match(html,/6\.6% of recorded cash is free/);
  assert.doesNotMatch(html,/Stay Mad\. Plan smart/);
  assert.match(html,/\$1,204\.07/);assert.match(html,/\$730\.00/);assert.match(html,/\$395\.00/);
  assert.match(html,/Funding expected from Coffee/);
  assert.match(html,/aria-label="Total funded budget"/);
  assert.match(html,/\$7,584\.06/);
  assert.match(html,/Edit total budget/);
  assert.match(html,/Budget used \/ total funded/);
  assert.match(html,/\$7,504\.99/);
  assert.match(html,/Used = paid costs \+ unpaid bills \+ reserved plans/);
  assert.ok(html.indexOf('aria-label="Total funded budget"') < html.indexOf('aria-label="Spending decision"'));
  assert.match(html,/href="\/admin\/payments"[^>]*>Manage payments/);
  assert.match(html,/href="\/admin\/commitments"[^>]*>Manage work &amp; bills/);
  assert.match(html,/href="\/admin\/overhead"[^>]*>Manage overhead &amp; plans/);
  assert.match(html,/href="\/admin\/projects"[^>]*>Edit game budgets/);
  assert.match(html,/href="\/admin\/reconciliation"[^>]*>Reconcile bank balance/);
  assert.doesNotMatch(html,/ALL PLANS FIT|STUDIO BUDGET|FUNDED BUDGET · ALL PLANS INCLUDED|\$7,109\.99|\$474\.07/);
});

test("promise is excluded from available money and current funding metadata overrides a stale cached cap",()=>{
  const html=render(<GmgKpiVisualBoard {...base} cap={11210} funding={{...sample,promisedAmount:"9999.00",outstandingAmount:"9999.00",promiseItems:[{...sample.promiseItems[0],promisedAmount:"9999.00"}],fundingReceivedTotal:"7584.06"}}/>);
  assert.match(html,/role="status">\$79\.07/);
  assert.match(html,/\$9,999\.00/);
  assert.doesNotMatch(html,/\$4,830\.01|\$3,705\.01/);
});

test("itemized Coffee funding displays both owed categories without increasing available money",()=>{
  const funding:GmgFunding={...sample,promisedAmount:"2090.00",outstandingAmount:"2090.00",fundingReceivedTotal:"7584.06",promiseItems:[sample.promiseItems[0],{id:"bonuses",label:"Bonus funding",promisedAmount:"500.00",receivedAmount:"0.00",notes:"Owner confirmed still owed; separate from the received $3,000"}]};
  const html=render(<GmgKpiVisualBoard {...base} funding={funding}/>);
  assert.match(html,/\$2,090\.00/);assert.match(html,/Agreed reset carry-forward/);assert.match(html,/Bonus funding/);assert.match(html,/\$500\.00/);
  assert.match(html,/Download breakdown/);assert.match(html,/role="status">\$79\.07/);
});

test("unconfirmed cash does not advertise spendable money or an all-clear state",()=>{
  const html=render(<GmgKpiVisualBoard {...base} fundingReceivedVerified={false} cap={11210}/>);
  assert.match(html,/Confirm cash before planning new spending/);
  assert.match(html,/role="status">Not confirmed/);
  assert.doesNotMatch(html,/Available for new spending|ALL PLANS FIT/);
  assert.doesNotMatch(html,/= Cash remaining in records/);
});

test("overcommitment is a funding shortfall instead of a positive spendable amount",()=>{
  const html=render(<GmgKpiVisualBoard {...base} cap={1000} categories={[{label:"Work",paid:900,approved:150,planned:50,total:1100}]} remainingGameReservations={0}/>);
  assert.match(html,/More funding needed for existing plans/);
  assert.match(html,/role="status">\$100\.00/);
  assert.match(html,/\$50\.00 of unpaid bills is already unfunded/);
  assert.doesNotMatch(html,/Available for new spending/);
});

test("unresolved historical difference is visible separately and is never classified as Coffee debt",()=>{
  const funding:GmgFunding={...sample,fundingReceivedTotal:"7584.06",reconciliation:{previousBudget:"11210.00",unpaidPromiseAtBaseline:"1590.00",fundedBaseline:"7584.06",difference:"2035.94",asOfDate:"2026-10-20",status:"unresolved",notes:"No additional Coffee debt has been established."}};
  const html=render(<GmgKpiVisualBoard {...base} funding={funding}/>);
  assert.match(html,/Historical funding review · \$2,035\.94 difference from the old plan/);
  assert.match(html,/not confirmed additional debt from Coffee/);
  assert.match(html,/role="status">\$79\.07/);
});

test("Truboo stays interactive in the header independently of the cash warning",()=>{
 const html=render(<FinancePageHeader preview/>);
 assert.match(html,/finance-header-mascot/);assert.match(html,/Say hi to Truboo/);assert.match(html,/Record a payment/);
});
