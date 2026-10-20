import assert from 'node:assert/strict';
import {test} from 'node:test';
import {forecastOverhead,overheadOccurrenceKey,type OverheadDashboardData} from './overhead';
import {upcomingOverheadBills} from './overhead-bills';
import {overheadBillId} from './overhead-occurrence';
const schedule={id:'11111111-1111-4111-8111-111111111111',projectId:'gmg',commitmentId:'oct',name:'Codex',amount:'200.00',currency:'USD' as const,cadence:'monthly' as const,startsOn:'2026-10-15',endsOn:null,active:true,sourceEvidence:'Bank charge October 15',notes:null,updatedAt:'2026-10-20T00:00:00Z',updatedBy:'Owner'};
const base:OverheadDashboardData={today:'2026-10-20',projects:[{id:'gmg',name:'Overhead',studioName:'PartnerStudio'}],schedules:[schedule],commitments:[{id:'oct',projectId:'gmg',projectName:'Overhead',studioName:'PartnerStudio',label:'October subscription',amount:'200',currency:'USD',status:'PAID',dueDate:'2026-10-15',paid:'200',pending:'0'}],payments:[{id:'octpay',commitmentId:'oct',projectId:'gmg',projectName:'Overhead',studioName:'PartnerStudio',label:'Codex',amount:'200',currency:'USD',paidOn:'2026-10-20',method:'Bluevine'}]};
test('cash planning includes next calendar month once; recorded payment date does not duplicate the bank month',()=>{
 const rows=upcomingOverheadBills(base);assert.deepEqual(rows.map(r=>[r.dueDate,r.amount,r.kind,r.status]),[['2026-11-15',200,'forecast','SCHEDULED']]);assert.equal(upcomingOverheadBills(base,new Set(['forestly'])).length,0);
 assert.equal(overheadBillId(schedule.id,'2026-11-15'),overheadBillId(schedule.id,'2026-11-15'));assert.notEqual(overheadBillId(schedule.id,'2026-11-15'),overheadBillId(schedule.id,'2026-12-15'));
});
test('tagged occurrences cover payments regardless of payment date, pending never counts as paid, cancellation releases that period',()=>{
 const bill={...base.commitments[0],id:'nov',status:'APPROVED',dueDate:'2026-11-15',paid:'50',pending:'150',notes:overheadOccurrenceKey(schedule.id,'2026-11-15')};
 const d={...base,commitments:[...base.commitments,bill]};assert.equal(upcomingOverheadBills(d).length,0);const occurrence=forecastOverhead(d,2,true).find(r=>r.dueOn==='2026-11-15')!;assert.equal(occurrence.coveredByPayments,50);assert.equal(occurrence.coveredByOpenCommitment,150);
 assert.equal(upcomingOverheadBills({...d,commitments:[...base.commitments,{...bill,status:'PAID',paid:'200'}]}).length,0);
 assert.equal(upcomingOverheadBills({...d,commitments:[...base.commitments,{...bill,status:'CANCELLED',paid:'0',pending:'0'}]}).length,0);
});
test('unpaid estimates persist after their date, month end clamps, ended/inactive schedules stop future allowances',()=>{
 const later=upcomingOverheadBills({...base,today:'2026-12-01'});assert.deepEqual(later.map(r=>r.dueDate),['2026-11-15','2026-12-15','2027-01-15']);
 const monthEnd={...base,today:'2027-01-31',commitments:[],payments:[],schedules:[{...schedule,startsOn:'2027-01-31'}]};assert.deepEqual(upcomingOverheadBills(monthEnd).map(r=>r.dueDate),['2027-01-31','2027-02-28']);
 assert.equal(upcomingOverheadBills({...base,schedules:[{...schedule,active:false}]}).length,0);
 assert.equal(upcomingOverheadBills({...base,schedules:[{...schedule,endsOn:'2026-10-31'}]}).length,0);
});
test('conditional personnel estimates remain unapproved and currencies use the configured rate',()=>{
 const d={...base,schedules:[{...schedule,commitmentId:null,name:'Conditional manager rate',currency:'ROBUX' as const,amount:'1000',startsOn:'2026-11-10',notes:'After October payment; not approved.'}]};const row=upcomingOverheadBills(d,undefined,.004)[0];assert.equal(row.amount,4);assert.equal(row.status,'SCHEDULED');assert.match(row.notes!,/not approved/);
});
