import {test} from "node:test";
import assert from "node:assert/strict";
import {cashHealth} from "./cash-health";
test("a small positive balance is a low buffer, never an all-clear or spending pause",()=>{
 const state=cashHealth(1204.07,79.07);
 assert.equal(state.level,"tight");assert.ok(state.freePercent!<7);assert.equal(state.label,"Low cash buffer");
 assert.equal(cashHealth(1000,100).level,"tight");assert.equal(cashHealth(1000,100.01).level,"healthy");
});
test("unknown, zero, and negative cash do not produce healthy warnings",()=>{
 assert.equal(cashHealth(100,99,true).level,"unknown");assert.equal(cashHealth(100,99,true).freePercent,null);
 assert.equal(cashHealth(100,0).label,"No free cash");assert.equal(cashHealth(100,-100).level,"shortfall");assert.equal(cashHealth(-100,-100).level,"shortfall");
});
