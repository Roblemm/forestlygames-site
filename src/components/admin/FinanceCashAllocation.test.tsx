import {test} from "node:test";
import assert from "node:assert/strict";
import {renderToStaticMarkup} from "react-dom/server";
import {FinanceCashAllocation} from "./FinanceCashAllocation";
const render=(props:React.ComponentProps<typeof FinanceCashAllocation>)=>renderToStaticMarkup(<FinanceCashAllocation {...props}/>);
const base={cash:1204.07,owed:730,reserved:395,available:79.07,unknown:false};
test("money flow repeats spendable cash in the headline and Left tile without repeating recorded cash",()=>{
 const html=render(base);
 for(const value of ["1,204.07","730.00","395.00"])assert.equal(html.split(value).length-1,1);
 assert.equal(html.split("79.07").length-1,2);assert.match(html,/Low cash buffer/);assert.match(html,/Bank check needed/);assert.match(html,/Bills details/);assert.match(html,/Reserved details/);assert.match(html,/Left details/);
 assert.doesNotMatch(html,/free cash|already committed|%|role="dialog"|finance-allocation-visual|2,090|1,590/);
});
test("shortfall is labelled as a deficit and does not draw unfunded cash flows",()=>{
 const html=render({...base,cash:100,owed:150,reserved:50,available:-100});
 assert.match(html,/Funding shortfall/);assert.match(html,/Shortfall details/);assert.doesNotMatch(html,/Left details|finance-flow-ribbons" aria-hidden="true"><svg/);
});
test("unknown cash never displays a computed spendable balance or cash flow",()=>{
 const html=render({...base,cash:0,available:-1125,unknown:true});
 assert.match(html,/Unconfirmed/);assert.match(html,/Cash needs confirmation/);assert.doesNotMatch(html,/\$0\.00|\$1,125\.00|finance-flow-ribbons" aria-hidden="true"><svg/);
});
test("zero and sub-dollar cash remain accurate",()=>{
 const zero=render({cash:0,owed:0,reserved:0,available:0,unknown:false});
 assert.match(zero,/No free cash/);assert.doesNotMatch(zero,/Shortfall details|Funding shortfall/);
 const small=render({cash:0.5,owed:0.3,reserved:0,available:0.2,unknown:false});
 assert.equal(small.split('$0.50').length-1,1);assert.equal(small.split('$0.30').length-1,1);assert.equal(small.split('$0.20').length-1,2);
});
