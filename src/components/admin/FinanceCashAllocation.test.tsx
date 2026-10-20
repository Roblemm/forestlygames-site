import {test} from "node:test";
import assert from "node:assert/strict";
import {renderToStaticMarkup} from "react-dom/server";
import {FinanceCashAllocation} from "./FinanceCashAllocation";
test("cash chart allocates only cash on record, with explicit bill, plan and free amounts",()=>{
 const html=renderToStaticMarkup(<FinanceCashAllocation cash={1204.07} owed={730} reserved={395} available={79.07} unknown={false}/>);
 assert.match(html,/6\.6%/);assert.match(html,/93\.4% of recorded cash is already committed/);
 for(const value of ["1,204.07","730.00","395.00","79.07"])assert.ok(html.includes(value));
 assert.doesNotMatch(html,/2,090|1,590/);assert.match(html,/aria-pressed="false"/);
});
test("unfunded demands use a shortfall comparison, never an allocation donut pretending those demands are cash",()=>{
 const html=renderToStaticMarkup(<FinanceCashAllocation cash={100} owed={150} reserved={50} available={-100} unknown={false}/>);
 assert.match(html,/\$100\.00 more needed/);assert.match(html,/Commitments exceed recorded cash/);assert.doesNotMatch(html,/<svg/);
});
test("unknown cash is not graphed as zero or as money available",()=>{
 const html=renderToStaticMarkup(<FinanceCashAllocation cash={0} owed={730} reserved={395} available={-1125} unknown/>);
 assert.match(html,/Unconfirmed/);assert.doesNotMatch(html,/<svg|\$0\.00|aria-pressed/);
});
test("zero cash with no commitments has no invented shortfall and sub-dollar cash uses its actual denominator",()=>{
 const zero=renderToStaticMarkup(<FinanceCashAllocation cash={0} owed={0} reserved={0} available={0} unknown={false}/>);
 assert.match(zero,/No cash is currently available/);assert.doesNotMatch(zero,/Commitments exceed|more needed/);
 const cents=renderToStaticMarkup(<FinanceCashAllocation cash={0.5} owed={0.3} reserved={0} available={0.2} unknown={false}/>);
 assert.match(cents,/60\.0% of recorded cash is already committed/);
});
