import {test} from 'node:test';
import assert from 'node:assert/strict';
import {wholeBudget} from './whole-budget';
import {cents} from './money';
import type {FlowBreakdown} from './flow-breakdown';
const breakdown:FlowBreakdown={paid:[{id:'p1',projectId:'finished',project:'Finished game',label:'Work',kind:'paid',amount:400.05},{id:'p2',projectId:'active',project:'Active game',label:'Work',kind:'paid',amount:125.12}],bills:[{id:'b1',projectId:'finished',project:'Finished game',label:'Final bill',kind:'bill',amount:10.03},{id:'s1',projectId:'overhead',project:'Overhead',label:'Next month',kind:'forecast',amount:200}],reserved:[{id:'r1',projectId:'active',project:'Active game',label:'Unspent allocation',kind:'allocation',amount:50.09}]};
test('whole budget partitions every project, including historical spend, without double counting paid or reserves',()=>{
 const result=wholeBudget(1000,breakdown);assert.equal(result.allocated,785.29);assert.equal(result.left,214.71);assert.equal(result.shortfall,0);
 assert.equal(result.groups.find(g=>g.id==='finished')?.amount,410.08);assert.equal(result.groups.find(g=>g.id==='overhead')?.scheduled,200);
 assert.equal(result.groups.find(g=>g.id==='active')?.reserved,50.09);
 assert.equal(result.groups.reduce((n,g)=>n+cents(g.amount),0)+cents(result.left),100000);
 assert.equal(result.groups.reduce((n,g)=>n+cents(g.paid)+cents(g.bills)+cents(g.reserved)+cents(g.scheduled),0),cents(result.allocated));
});
test('overcommitted and zero budgets preserve actual costs and show the shortfall',()=>{
 const result=wholeBudget(700,breakdown);assert.equal(result.left,0);assert.equal(result.shortfall,85.29);assert.equal(result.allocated,785.29);
 assert.equal(wholeBudget(0,breakdown).shortfall,785.29);assert.deepEqual(wholeBudget(0,{paid:[],bills:[],reserved:[]}).groups,[]);
});
test('partial payment keeps paid and unpaid portions of the same commitment exactly once',()=>{
 const base={id:'same-agreement',projectId:'game',project:'Game',label:'Builder',status:'APPROVED',agreed:100,paid:40};
 const result=wholeBudget(200,{paid:[{...base,kind:'paid',amount:40}],bills:[{...base,kind:'bill',amount:60}],reserved:[]});
 assert.equal(result.groups.length,1);assert.equal(result.groups[0].amount,100);assert.equal(result.groups[0].paid,40);assert.equal(result.groups[0].bills,60);assert.equal(result.groups[0].rows.length,2);assert.equal(result.left,100);
});
test('recorded game advertising is attributed once while keeping its ledger editor identity',()=>{
 const ad={id:'ad',projectId:'advertising-ledger',project:'Advertising',label:'Game ads',kind:'paid' as const,amount:100,attributedProjectId:'game',attributedProject:'Game'};
 const result=wholeBudget(300,{paid:[ad,{id:'work',projectId:'game',project:'Game',label:'Work',kind:'paid',amount:50},{id:'topup',projectId:'advertising-ledger',project:'Advertising',label:'Bank top-up',kind:'paid',amount:75}],bills:[],reserved:[]});
 assert.equal(result.allocated,225);assert.equal(result.left,75);const game=result.groups.find(g=>g.id==='game');assert.equal(game?.amount,150);assert.equal(game?.rows.find(r=>r.id==='ad')?.projectId,'advertising-ledger');assert.equal(result.groups.find(g=>g.id==='advertising-ledger')?.amount,75);
});
