import assert from 'node:assert/strict';
import {test} from 'node:test';
import {fundingEvidence} from './funding-evidence';
test('historical itemized agreement amounts and source links are extracted without changing totals',()=>{
 const result=fundingEvidence('Agreed at reset: • Game A: $150 • Game B: $320 • Management: $290 (Void $200 + Crusty $90). Original source: https://discord.com/channels/1/2/3');
 assert.deepEqual(result.items.map(r=>r.amount),[150,320,290]);assert.equal(result.sources[0],'https://discord.com/channels/1/2/3');
});
test('signed reset adjustments stay signed; unstructured current notes are not invented as expenses',()=>{
 const result=fundingEvidence('+ $1,795 Old reserve\n− $605 Scope difference\n+ $5 Rounding');assert.deepEqual(result.items.map(r=>r.amount),[1795,-605,5]);
 assert.deepEqual(fundingEvidence('Coffee still owes $500').items,[]);
});

test('the first named expense in a note is included',()=>{
 assert.deepEqual(fundingEvidence('Game A: $150\nGame B: $320').items,[{label:'Game A',amount:150},{label:'Game B',amount:320}]);
});
