import {test} from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {FinanceExpenseBreakdown} from './FinanceExpenseBreakdown';
test('partial commitments identify paid and unpaid portions while retaining the actual editor identity',()=>{
 const base={id:'same-agreement',projectId:'game',project:'Game',label:'Builder',status:'APPROVED',agreed:100,paid:40};
 const html=renderToStaticMarkup(<FinanceExpenseBreakdown showPortion rows={[{...base,kind:'paid',amount:40},{...base,kind:'bill',amount:60}]}/>);
 assert.match(html,/Paid · Game/);assert.match(html,/Unpaid bill · Game/);assert.match(html,/Paid portion/);assert.equal(html.split('edit=same-agreement').length-1,2);assert.match(html,/\$40\.00/);assert.match(html,/\$60\.00/);
});
