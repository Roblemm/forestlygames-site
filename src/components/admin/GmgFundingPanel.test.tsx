import assert from "node:assert/strict";
import {test} from "node:test";
import {renderToStaticMarkup} from "react-dom/server";
import {AppRouterContext,type AppRouterInstance} from "next/dist/shared/lib/app-router-context.shared-runtime";
import {GmgFundingPanel} from "./GmgFundingPanel";
import {GmgKpiVisualBoard,GmgBudgetFooter,type GmgKpiVisualProps} from "./GmgKpiVisualBoard";
import {FinancePageHeader} from "./FinancePageHeader";
import type {GmgFunding} from "@/lib/budget/funding";
function render(child:React.ReactNode){return renderToStaticMarkup(<AppRouterContext.Provider value={{refresh(){}} as AppRouterInstance}>{child}</AppRouterContext.Provider>);}
const sample:GmgFunding={promisedAmount:"1590.00",receivedAmount:"0.00",outstandingAmount:"1590.00",promiseItems:[{id:"reset",label:"Agreed reset carry-forward",promisedAmount:"1590.00",receivedAmount:"0.00",notes:"Historical funding position confirmed by owner"}],notes:"Carry-forward confirmed by owner",source:"Owner",fundingReceivedTotal:null,fundingReceivedVerifiedAt:null,reconciliation:null,revision:null};
const base:GmgKpiVisualProps={fundingReceivedVerified:true,cap:7584.06,categories:[{label:"Work",paid:6379.99,approved:730,planned:225,total:7334.99}],remainingGameReservations:170,coffeePaidSoFar:0,budgetedGamesUsd:0,unallocatedToGames:0,leftAfterCoffeePayouts:0,leftAfterProjectBudgets:0,leftAfterDetailedCommitments:0,paidAllSourcesSoFar:6379.99,coffeePaidSourceConfigured:false,approvedUnpaid:730,plannedUnpaid:225,overpaid:0};
test("settings retains baseline and promise editing",()=>{
 const html=render(<GmgFundingPanel funding={sample}/>);assert.match(html,/Total funded budget/);assert.match(html,/Needs confirmation/);assert.match(html,/Unpaid promises are excluded/);assert.match(html,/Not included in cash until received/);assert.match(html,/Edit promised funding/);
});
test("overview replaces summary cards and percentages with one flow and keeps budget editing in footer",()=>{
 const props={...base,funding:{...sample,fundingReceivedTotal:"7584.06"},hideDetails:true};
 const html=render(<><GmgKpiVisualBoard {...props}/><GmgBudgetFooter {...props}/></>);
 for(const amount of ['1,204.07','730.00','395.00'])assert.equal(html.split(amount).length-1,1);
 assert.equal(html.split("79.07").length-1,2);assert.match(html,/Low cash buffer/);assert.match(html,/From Coffee/);assert.match(html,/Edit total budget/);assert.match(html,/Allocated \/ total budget/);assert.match(html,/\$7,504\.99/);
 assert.doesNotMatch(html,/finance-spending|finance-cash-breakdown|finance-allocation-visual|%|<details[^>]* open/);
});
test("unreceived promise cannot raise cash and current funding metadata overrides stale cap",()=>{
 const html=render(<GmgKpiVisualBoard {...base} cap={11210} hideDetails funding={{...sample,promisedAmount:"9999.00",outstandingAmount:"9999.00",promiseItems:[{...sample.promiseItems[0],promisedAmount:"9999.00"}],fundingReceivedTotal:"7584.06"}}/>);
 assert.match(html,/\$79\.07/);assert.match(html,/\$9,999\.00/);assert.doesNotMatch(html,/\$4,830\.01|\$3,705\.01/);
});
test("Coffee receipt categories and editing stay behind a closed breakdown",()=>{
 const funding:GmgFunding={...sample,promisedAmount:"2090.00",outstandingAmount:"2090.00",fundingReceivedTotal:"7584.06",promiseItems:[sample.promiseItems[0],{id:"bonuses",label:"Bonus funding",promisedAmount:"500.00",receivedAmount:"0.00",notes:"Owner confirmed still owed"}]};
 const html=render(<GmgKpiVisualBoard {...base} hideDetails funding={funding}/>);
 assert.match(html,/\$2,090\.00/);assert.match(html,/<details class="finance-coffee-breakdown"><summary>Breakdown/);assert.match(html,/Agreed reset carry-forward/);assert.match(html,/Bonus funding/);assert.match(html,/Download breakdown/);assert.match(html,/Edit promised funding/);assert.match(html,/Record funding/);
});
test("unconfirmed funding does not advertise spendable cash",()=>{
 const html=render(<GmgKpiVisualBoard {...base} fundingReceivedVerified={false} cap={11210} hideDetails/>);
 assert.match(html,/Cash needs confirmation/);assert.match(html,/Unconfirmed/);assert.doesNotMatch(html,/\$4,830\.01|\$3,705\.01/);
});
test("overcommitment shows shortfall instead of positive leftover",()=>{
 const html=render(<GmgKpiVisualBoard {...base} cap={1000} categories={[{label:"Work",paid:900,approved:150,planned:50,total:1100}]} remainingGameReservations={0} hideDetails/>);
 assert.match(html,/Shortfall details/);assert.match(html,/Funding shortfall/);assert.doesNotMatch(html,/Left details/);
});
test("historical difference stays separate in collapsed history",()=>{
 const funding:GmgFunding={...sample,fundingReceivedTotal:"7584.06",reconciliation:{previousBudget:"11210.00",unpaidPromiseAtBaseline:"1590.00",fundedBaseline:"7584.06",difference:"2035.94",asOfDate:"2026-10-20",status:"unresolved",notes:"No additional Coffee debt has been established."}};
 const html=render(<GmgKpiVisualBoard {...base} funding={funding}/>);
 assert.match(html,/<strong>History<\/strong>/);assert.match(html,/Reset comparison/);assert.match(html,/\$2,035\.94/);assert.match(html,/not an additional bill/);assert.doesNotMatch(html,/<details[^>]* open/);
});
test("Truboo remains interactive in the sparse header",()=>{
 const html=render(<FinancePageHeader preview/>);assert.match(html,/Say hi to Truboo/);assert.match(html,/Overview/);assert.match(html,/Moonlit Studio/);assert.match(html,/Record payment/);assert.doesNotMatch(html,/Know what you can spend/);
});

test("released allocations and newly received funds update the headline while the reset snapshot stays fixed",()=>{
 const funding:GmgFunding={...sample,promisedAmount:"2090.00",receivedAmount:"500.00",outstandingAmount:"1590.00",fundingReceivedTotal:"8084.06",reconciliation:{previousBudget:"11210.00",unpaidPromiseAtBaseline:"1590.00",fundedBaseline:"7584.06",difference:"2035.94",asOfDate:"2026-10-20",status:"unresolved",notes:"Original reset evidence"}};
 const props={...base,remainingGameReservations:0,funding};
 const html=render(<><GmgKpiVisualBoard {...props}/><GmgBudgetFooter {...props}/></>);
 assert.match(html,/Left after bills &amp; plans/);assert.equal(html.split('$749.07').length-1,2);assert.match(html,/\$1,704\.07/);assert.match(html,/\$7,334\.99/);assert.match(html,/\$8,084\.06/);assert.match(html,/\$7,584\.06/);assert.match(html,/Historical snapshot/);assert.match(html,/Cash-reconciled baseline/);
});

test("next month overhead reduces available cash without presenting unapproved estimates as debt",()=>{
 const props={...base,cap:7784.06,funding:{...sample,fundingReceivedTotal:"7784.06"},categories:[{label:"Work",paid:6579.99,approved:780,planned:0,total:7359.99}],remainingGameReservations:0,scheduledOverhead:150};
 const html=render(<><GmgKpiVisualBoard {...props}/><GmgBudgetFooter {...props}/></>);
 assert.equal(html.split('$274.07').length-1,2);assert.match(html,/\$1,204\.07/);assert.match(html,/Bills &amp; upcoming/);assert.match(html,/\$930\.00/);assert.match(html,/Scheduled · not approved/);assert.match(html,/Total held/);assert.doesNotMatch(html,/Total owed: <strong>\$930/);assert.match(html,/\$7,509\.99/);assert.match(html,/\$7,784\.06/);
});
