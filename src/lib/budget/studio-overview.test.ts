import test from "node:test";
import assert from "node:assert/strict";
import { studioOverviewTotals, studioBudgetState } from "./studio-overview";

test("warning distinguishes plans-only, existing bills, and already overspent",()=>{
  assert.deepEqual(studioBudgetState(3000,1000,2000,5000),{overallOver:1000,billsOutsideBudget:0,paidOver:0});
  assert.deepEqual(studioBudgetState(4470,1565,2050,5000),{overallOver:3085,billsOutsideBudget:1035,paidOver:0});
  assert.deepEqual(studioBudgetState(4470,1565,50,0),{overallOver:6085,billsOutsideBudget:1565,paidOver:4470});
  assert.deepEqual(studioBudgetState(4470,1565,50,8000),{overallOver:0,billsOutsideBudget:0,paidOver:0});
});

test("studio totals include overhead paid, owed, and planned without adding reservations twice",()=>{
  const totals=studioOverviewTotals([
    {paid:3495,approved:1565,planned:50},
    {paid:750,approved:0,planned:0},
    {paid:225,approved:100,planned:30},
  ],2000);
  assert.deepEqual(totals,{paid:4470,owed:1665,planned:80,used:6135,future:2080});
  assert.equal(totals.used-5000,1135);
  assert.equal(totals.used+totals.future-5000,3215);
});
