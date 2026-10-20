import {test} from "node:test";
import assert from "node:assert/strict";
import {buildCoffeeFundingStatement} from "./funding-statement";
import type {GmgFunding} from "./funding";

const funding:GmgFunding={promisedAmount:"2090.00",receivedAmount:"0.00",outstandingAmount:"2090.00",promiseItems:[{id:"reset",label:"Agreed reset carry-forward",promisedAmount:"1590.00",receivedAmount:"0.00",notes:"Historical reset breakdown; later payments do not create new bills."},{id:"bonuses",label:"Bonus funding",promisedAmount:"500.00",receivedAmount:"0.00",notes:"Owner confirmed still owed on October 20, 2026."}],notes:"",source:"Owner",fundingReceivedTotal:"7584.06",fundingReceivedVerifiedAt:null,revision:null,reconciliation:null};

test("funding statement explains both categories and keeps received $3000 outside outstanding $2090",()=>{
  const receipt=buildCoffeeFundingStatement(funding,"October 20, 2026");
  assert.match(receipt,/Total still owed: \$2,090\.00/);assert.match(receipt,/### Agreed reset carry-forward/);assert.match(receipt,/### Bonus funding/);
  assert.match(receipt,/Still owed: \$1,590\.00/);assert.match(receipt,/Still owed: \$500\.00/);assert.match(receipt,/Historical reset breakdown/);
  assert.match(receipt,/separate \$3,000 funding was already received/);assert.doesNotMatch(receipt,/\$5,090/);
});

test("partial receipts stay attributed to their categories and reduce the outstanding statement once",()=>{
  const receipt=buildCoffeeFundingStatement({...funding,receivedAmount:"150.00",outstandingAmount:"1940.00",promiseItems:[{...funding.promiseItems[0],receivedAmount:"100.00"},{...funding.promiseItems[1],receivedAmount:"50.00"}]},"October 20, 2026");
  assert.match(receipt,/Total still owed: \$1,940\.00/);assert.match(receipt,/Still owed: \$1,490\.00/);assert.match(receipt,/Still owed: \$450\.00/);
  assert.match(receipt,/Received against the categories above: \$150\.00/);
});
