import {test} from 'node:test';
import assert from 'node:assert/strict';
import {actualProjectCosts} from './actual-project-costs';
import {wholeBudget} from './whole-budget';
import type {AdvertisingGameCost} from './advertising';
import type {FlowBreakdown} from './flow-breakdown';
const report=(extra:Partial<AdvertisingGameCost>={}):AdvertisingGameCost=>({sourceAccountId:'account',universeId:'123',label:'Game',projectId:'game',projectName:'Game',studioId:'gmg',studioName:'PartnerStudio',currency:'USD',amount:'250.17',historicalAmount:'200',sinceResetAmount:'50.17',reportView:'Default',fundingLabel:'Unknown',...extra});
const data:FlowBreakdown={paid:[{id:'work',projectId:'game',project:'Game',label:'Work',amount:300.03,kind:'paid'},{id:'ad',projectId:'ad-ledger',attributedProjectId:'game',attributedProject:'Game',project:'Advertising',label:'Old ads',amount:100,kind:'paid',costType:'advertising'},{id:'topup',projectId:'ad-ledger',project:'Advertising',label:'Bank top-up',amount:97.70,kind:'paid',costType:'advertising'}],bills:[{id:'work',projectId:'game',project:'Game',label:'Work balance',amount:60.02,kind:'bill'},{id:'forecast',projectId:'overhead',project:'Overhead',label:'Next month',amount:200,kind:'forecast'}],reserved:[{id:'plan',projectId:'game',project:'Game',label:'Plan',amount:50,kind:'plan'}]};
test('actual ads replace ledger ads exactly once; plans, future overhead and unassigned top-ups do not become delivery costs',()=>{
 const input={...data,reportedAds:[report(),report({reportView:'AllUsers',amount:'999'}),report({currency:'Ad Credit',amount:'70'})]},snapshot=JSON.stringify(input),budgetBefore=wholeBudget(1000,input);
 const result=actualProjectCosts(input),game=result.projects[0];
 assert.equal(result.total,610.22);assert.equal(game.paid,300.03);assert.equal(game.bills,60.02);assert.equal(game.ads,250.17);assert.equal(game.adCredits,70);assert.equal(game.rows.length,3);assert.equal(result.unassignedAdPayments[0].amount,97.7);
 assert.equal(JSON.stringify(input),snapshot);assert.deepEqual(wholeBudget(1000,input),budgetBefore);
});
test('zero report replaces recorded ads, absent report stays labelled recorded, and report-only inactive games appear',()=>{
 const zero=actualProjectCosts({...data,reportedAds:[report({amount:'0'})]});assert.equal(zero.projects[0].ads,0);assert.equal(zero.total,360.05);
 const missing=actualProjectCosts(data);assert.equal(missing.projects[0].recordedAdsFallback,true);assert.equal(missing.total,460.05);
 const old=actualProjectCosts({paid:[],bills:[],reserved:[],reportedAds:[report({projectId:'finished',projectName:'Finished game',reportView:'AllUsers'})]});assert.equal(old.total,250.17);assert.equal(old.projects[0].name,'Finished game');
});
test('report selection is per account and currency, Ad Credit is never silently converted to USD',()=>{
 const result=actualProjectCosts({paid:[],bills:[],reserved:[],reportedAds:[report(),report({sourceAccountId:'second',amount:'10.01'}),report({currency:'Ad Credit',amount:'123.45'}),report({currency:'Ad Credit',reportView:'AllUsers',amount:'999'})]});assert.equal(result.total,260.18);assert.equal(result.projects[0].adCredits,123.45);assert.equal(result.projects[0].reports.length,3);
 assert.equal(actualProjectCosts({paid:[],bills:[],reserved:[],reportedAds:[report({currency:'Ad Credit',amount:'400'})]}).total,0);
});
