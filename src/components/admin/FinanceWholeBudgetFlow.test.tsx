import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {FinanceWholeBudgetFlow} from './FinanceWholeBudgetFlow';
const breakdown={paid:[{id:'old',projectId:'old',project:'Finished project',label:'Work',amount:600,kind:'paid' as const}],bills:[{id:'next',projectId:'overhead',project:'Overhead',label:'Next month',amount:150,kind:'forecast' as const,status:'SCHEDULED'}],reserved:[]};
test('whole-budget flow exposes exact project percentages and leaves itemized costs closed',()=>{
 const html=renderToStaticMarkup(<FinanceWholeBudgetFlow funded={1000} breakdown={breakdown}/>);
 assert.match(html,/Finished project: \$600.00, 60.0% of funded budget/);assert.match(html,/Overhead: \$150.00, 15.0% of funded budget/);assert.match(html,/Left unallocated: \$250.00, 25.0% of funded budget/);assert.match(html,/aria-expanded="false"/);assert.doesNotMatch(html,/finance-expense-list/);
});
test('unknown funding and zero funding never invent a usable balance or percentage',()=>{
 const unknown=renderToStaticMarkup(<FinanceWholeBudgetFlow funded={null} breakdown={breakdown}/>);assert.match(unknown,/unavailable/);assert.doesNotMatch(unknown,/\$[0-9]/);
 const zero=renderToStaticMarkup(<FinanceWholeBudgetFlow funded={0} breakdown={breakdown}/>);assert.match(zero,/\$750.00 over funded/);assert.match(zero,/Percentage unavailable/);assert.doesNotMatch(zero,/0\.0%|Infinity|NaN/);
});
