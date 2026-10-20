import assert from 'node:assert/strict';
import {test} from 'node:test';
import {buildFlowBreakdown} from './flow-breakdown';
import {summarizeLines,type FinancialLine} from './financial-lines';
import {remainingReservations} from './reservations';
const line=(patch:Partial<FinancialLine>):FinancialLine=>({id:'line',project_id:'game',project_name:'Game',studio_slug:'gmg',is_overhead:false,counts_against_studio_cap:true,label:'Person - Scripter',amount:'100.00',status:'APPROVED',due_date:null,paid:'0.00',pending:'0.00',currency:'USD',archived:false,...patch});
test('inline bills are actual remaining amounts and reconcile exactly to ledger totals',()=>{
 const lines=[line({id:'partial',amount:'200',paid:'70'}),line({id:'settled',paid:'100'}),line({id:'paid',status:'PAID',paid:'10'}),line({id:'cancelled',status:'CANCELLED'}),line({id:'overhead',is_overhead:true,amount:'340',label:'Management'})];
 const result=buildFlowBreakdown(lines,[]),s=summarizeLines(lines);
 assert.deepEqual(result.bills.map(r=>[r.id,r.amount]),[['partial',130],['overhead',340]]);
 assert.equal(result.bills.reduce((n,r)=>n+r.amount,0),s.approved);
});
test('plans plus per-game unused allocations reconcile without double-counting already reserved costs',()=>{
 const lines=[line({id:'planned',status:'PLANNED',amount:'225',paid:'0'})],allocations=[{id:'noobs',name:'Noobs vs Mad Army',budget:500,paid:330,approved:0,planned:0},{id:'over',name:'Over budget game',budget:100,paid:90,approved:10,planned:25}];
 const result=buildFlowBreakdown(lines,allocations);
 assert.deepEqual(result.reserved.map(r=>[r.id,r.amount]),[['planned',225],['allocation-noobs',170]]);
 assert.equal(result.reserved.reduce((n,r)=>n+r.amount,0),summarizeLines(lines).planned+remainingReservations(allocations));
});
