import {test} from "node:test";
import assert from "node:assert/strict";
import {studioToday,calendarDaysAfter} from "./finance-dates";
test("overdue cutoff stays on the studio calendar when UTC has entered tomorrow",()=>{
 assert.equal(studioToday(new Date("2026-10-21T01:30:00Z")),"2026-10-20");
 assert.equal(calendarDaysAfter("2026-10-20",14),"2026-11-03");
 assert.equal(calendarDaysAfter("2026-12-25",14),"2027-01-08");
});
