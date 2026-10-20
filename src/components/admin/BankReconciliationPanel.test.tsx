import assert from "node:assert/strict";
import {test} from "node:test";
import {renderToStaticMarkup} from "react-dom/server";
import {AppRouterContext,type AppRouterInstance} from "next/dist/shared/lib/app-router-context.shared-runtime";
import {BankReconciliationPanel} from "./BankReconciliationPanel";
import type {BankReconciliationData} from "@/lib/budget/bank-reconciliation";

const data:BankReconciliationData={
 accounts:[{key:"bluevine",label:"Bluevine business"}],
 account:{key:"bluevine",label:"Bluevine business",cutoffDate:"2026-09-21",openingBalance:"2.18",verifiedBalance:"1172.07",asOfDate:"2026-10-20",balanceEvidence:"Owner confirmed dashboard; CSV transaction net agrees",openingEvidence:"Pre-period transaction net; Balance column ignored",notes:null},
 totals:{credits:"3000.56",debits:"1830.67",receivedFunding:"3000.00",interest:"0.56",calculatedBalance:"1172.07",statementDifference:"0.00",recordedPayments:"1798.69",recordedPaymentEstimate:"1204.05",recordsVsStatement:"31.98",personalExplainedDebits:"31.98",afterPersonalExplanations:"0.00",unmatchedDebitAmount:"90.00",candidateRows:1,unreviewedRows:0,matchedRows:0},
 agreedPosition:"Preserve existing $1,590 carry-forward; not a zero reset",payments:[],
 transactions:[{id:"bank90",fingerprint:"hash",bookedDate:"2026-10-13",description:"Transfer to Bank of Ame (0885)",amount:"-90.00",sourceFilename:"statement.csv",sourceHash:"hash",reviewStatus:"needs_review",category:"transfer",reviewNotes:"Method and date mismatch; amount alone does not prove Crusty payment",reviewEvidence:"Original CSV",updatedAt:"2026-10-20T00:00:00Z",confirmedAmount:"0.00",unmatchedAmount:"90.00",matchStatus:"needs_review",matches:[{paymentId:"existing90",amount:"90.00",status:"candidate",evidence:"Amount comparison only",notes:null,updatedAt:"2026-10-20T00:00:00Z",personLabel:"Crusty",project:"Overhead",paymentAmount:"90.00"}]}],
};
function html(value:BankReconciliationData){return renderToStaticMarkup(<AppRouterContext.Provider value={{refresh(){}} as AppRouterInstance}><BankReconciliationPanel initialStatus="all" data={value}/></AppRouterContext.Provider>);}

test("bank page keeps actual cash, promises, estimates and unresolved payment candidates distinct",()=>{
 const markup=html(data);
 assert.match(markup,/\$1,172\.07/);assert.match(markup,/\$1,204\.05/);assert.match(markup,/Funding actually received/);
 assert.match(markup,/Unreceived promises from Coffee are excluded/);
 assert.match(markup,/Candidate matches do not confirm that assumption/);
 assert.match(markup,/zero arithmetic difference does not confirm every transaction/);
 assert.match(markup,/Method and date mismatch/);assert.match(markup,/Candidate, not confirmed/);
 assert.match(markup,/Bank debit still unmatched \$90\.00/);
 assert.match(markup,/not a zero reset/);assert.doesNotMatch(markup,/NaN|Invalid Date/);
});

test("settled personal explanation preserves debit and does not present an invented repayment credit",()=>{
 const original=data.transactions[0];
 const markup=html({...data,transactions:[{...original,id:"discord",description:"PAYPAL *DISCORD",amount:"-31.98",category:"personal_repaid",reviewStatus:"explained",matchStatus:"explained",matches:[],unmatchedAmount:"31.98",reviewNotes:"Loddy repaid per owner; credit date and account unverified"}]});
 assert.match(markup,/\-\$31\.98/);assert.match(markup,/credit date and account unverified/);
 assert.match(markup,/does not create a bank credit or an outstanding debt/);
 assert.doesNotMatch(markup,/\+\$31\.98/);
});

test("without source statement the page does not invent a balance",()=>{
 const markup=html({accounts:[],account:null,totals:null,transactions:[],payments:[],agreedPosition:null});
 assert.match(markup,/No bank statement imported yet/);assert.doesNotMatch(markup,/\$0\.00/);
});
