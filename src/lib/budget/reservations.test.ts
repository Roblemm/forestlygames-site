import test from "node:test";
import assert from "node:assert/strict";
import { remainingReservations } from "./reservations";

test("an overrun cannot consume another game's protected reservation", () => {
  assert.equal(remainingReservations([
    {budget:500,paid:600,approved:0,planned:0},
    {budget:2000,paid:0,approved:0,planned:0},
  ]),2000);
});
test("existing costs and plans are not counted again as unused allocations", () => {
  assert.equal(remainingReservations([{budget:500,paid:100,approved:200,planned:50}]),150);
  assert.equal(remainingReservations([{budget:0,paid:100,approved:200,planned:50}]),0);
});
