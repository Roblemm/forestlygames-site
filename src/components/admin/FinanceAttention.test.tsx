import assert from "node:assert/strict";
import {test} from "node:test";
import {renderToStaticMarkup} from "react-dom/server";
import {FinanceAttention,dueLabel,paymentActionHref,type AttentionItem} from "./FinanceAttention";
const row:AttentionItem={id:"agreement-1",projectId:"game-1",projectName:"Mad Satisfying",personLabel:"Sean - Scripter",studioSlug:"gmg",studioName:"Moonlit Studio",amountRemaining:130,dueDate:"2026-07-12",publicCode:"C052",agreementNeedsReview:false};
test("overdue tasks show correct relative due date, studio, amount and an exact payment action",()=>{
 const html=renderToStaticMarkup(<FinanceAttention today="2026-10-20" owed={1280} payments={[row]} reviews={[]}/>);
 assert.match(html,/100 days overdue/);assert.match(html,/\$130\.00/);assert.match(html,/>PartnerStudio</);assert.match(html,/project=game-1&amp;pay=agreement-1/);assert.match(html,/project=game-1&amp;edit=agreement-1/);assert.match(html,/aria-selected="true"[^>]*>Overdue payments/);
});
test("an agreement flagged for review opens that record instead of immediately requesting payment",()=>{
 const html=renderToStaticMarkup(<FinanceAttention today="2026-10-20" owed={1280} payments={[{...row,agreementNeedsReview:true}]} reviews={[]}/>);
 assert.match(html,/Review requested/);assert.match(html,/Review agreement/);assert.doesNotMatch(html,/pay=agreement-1/);
});
test("empty overdue queue defaults to reviews and no generic all-clear claim replaces an unresolved review",()=>{
 const html=renderToStaticMarkup(<FinanceAttention today="2026-10-20" owed={1280} payments={[]} reviews={[row]}/>);
 assert.match(html,/aria-selected="true"[^>]*>Agreements to review/);assert.match(html,/Needs review/);assert.doesNotMatch(html,/No overdue payments in the records/);
 assert.equal(dueLabel("2026-10-20","2026-10-20"),"Due today");assert.equal(dueLabel("2026-10-22","2026-10-20"),"Due in 2 days");
 assert.equal(paymentActionHref({id:"a&b",projectId:"p/q"}),"/admin/commitments?project=p%2Fq&pay=a%26b");
});
