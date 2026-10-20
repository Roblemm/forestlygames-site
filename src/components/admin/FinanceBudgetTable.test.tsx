import {test} from "node:test";
import assert from "node:assert/strict";
import {renderToStaticMarkup} from "react-dom/server";
import {FinanceBudgetTable,type FinanceBudgetRow} from "./FinanceBudgetTable";
const row:FinanceBudgetRow={id:"game-1",name:"Mad Lucky",status:"Cancelled",budget:550,paid:500,unpaidPlanned:105,reportedAdsUsd:1200,budgetedAdsUsd:25,studioSlug:"gmg",studioName:"Moonlit Studio"};
test("project budgets expose ads and a direct editor while report-only spend never changes the used total",()=>{
 const html=renderToStaticMarkup(<FinanceBudgetTable rows={[row]} caption="Game budgets" initialView="all" showStudio/>);
 assert.match(html,/Ads reported/);assert.match(html,/\$1,200\.00/);assert.match(html,/In budget: \$25\.00/);assert.match(html,/\$605\.00/);assert.match(html,/\$55\.00 over/);
 assert.match(html,/\/admin\/projects\/game-1\?tab=settings/);assert.match(html,/Edit budget/);
 assert.doesNotMatch(html,/Legacy reserve|>Rule<|opacity-|bg-zinc-950|\$1,805\.00/);
});
test("missing reports remain visibly unknown, zero-dollar reports remain zero, and cancelled rows retain readable status",()=>{
 const missing=renderToStaticMarkup(<FinanceBudgetTable rows={[{...row,reportedAdsUsd:null}]} caption="Budgets" initialView="all"/>);
 assert.match(missing,/No USD report/);assert.match(missing,/status-cancelled/);assert.match(missing,/⛔ Cancelled/);
 const zero=renderToStaticMarkup(<FinanceBudgetTable rows={[{...row,reportedAdsUsd:0}]} caption="Budgets" initialView="all"/>);
 assert.doesNotMatch(zero,/No USD report/);
});
test("cancelled costs remain available as separate historical records, while current overruns get a visible risk state",()=>{
 const html=renderToStaticMarkup(<FinanceBudgetTable rows={[row,{...row,id:"active",status:"Active"}]} caption="Budgets" initialView="all"/>);
 assert.match(html,/data-lifecycle="active" data-budget-condition="over"/);
 assert.match(html,/data-lifecycle="cancelled" data-budget-condition="history"/);
 assert.match(html,/aria-pressed="false"[^>]*>🗄️ Cancelled/);
 assert.doesNotMatch(renderToStaticMarkup(<FinanceBudgetTable rows={[row]} caption="Active only"/>),/data-lifecycle="cancelled"/);
 assert.match(renderToStaticMarkup(<FinanceBudgetTable rows={[row,{...row,status:"Updating",id:"updating"}]} caption="Active only"/>),/data-lifecycle="updating"/);
});
