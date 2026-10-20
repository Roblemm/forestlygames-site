import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {FinanceActualCostFlow} from './FinanceActualCostFlow';
test('cost view identifies actual ads and cost basis, with details closed and no fictitious cash balance',()=>{
 const html=renderToStaticMarkup(<FinanceActualCostFlow breakdown={{paid:[{id:'work',projectId:'game',project:'Game',label:'Developer',amount:300,kind:'paid'}],bills:[],reserved:[],reportedAds:[{sourceAccountId:'1',universeId:'2',projectId:'game',projectName:'Game',label:'Game',studioId:'gmg',studioName:'PartnerStudio',currency:'USD',amount:'200',historicalAmount:null,sinceResetAmount:null,reportView:'Default',fundingLabel:'Unknown'}]}}/>);
 assert.match(html,/\$500.00/);assert.match(html,/Actual ads \$200.00/);assert.match(html,/100.0% of known costs/);assert.match(html,/Cost view · not bank cash/);assert.match(html,/aria-expanded="false"/);assert.doesNotMatch(html,/finance-expense-list|Left unallocated|of funded budget|<details[^>]* open/);
});
