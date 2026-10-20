import assert from 'node:assert/strict';
import {test} from 'node:test';
import {needsAgreementReview} from './agreement-review';
test('paid, fully settled and overpaid work never requests agreement review',()=>{
 for(const row of [{status:'PAID',amount:100,paid:0},{status:'APPROVED',amount:100,paid:100},{status:'APPROVED',amount:100,paid:105},{status:'CANCELLED',amount:100,paid:0}])assert.equal(needsAgreementReview({...row,agreementNeedsReview:true}),false);
});
test('partial and unpaid work retain requested review; a pending payment is not recorded pay',()=>{
 assert.equal(needsAgreementReview({status:'APPROVED',amount:100,paid:99.99,agreementNeedsReview:true}),true);
 assert.equal(needsAgreementReview({status:'APPROVED',amount:100,paid:0,agreementNeedsReview:true}),true);
 assert.equal(needsAgreementReview({status:'PLANNED',amount:0,paid:0,agreementNeedsReview:true}),true);
 assert.equal(needsAgreementReview({status:'APPROVED',amount:100,paid:0,agreementNeedsReview:false}),false);
});
