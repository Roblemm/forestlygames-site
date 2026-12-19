import assert from "node:assert/strict";
import { test } from "node:test";
import * as z from "zod/v4";
import { commitmentCreateInput, globalRecordsInput, recordsInput, fullProjectValues, projectUpdateInput } from "./forestly-ops-contract";
import { PROJECT_PRIORITIES, PROJECT_STATUSES } from "./ops/project-status";

test("MCP project writes accept supported statuses and reject arbitrary strings", () => {
  for (const schema of [projectUpdateInput.shape.patch, fullProjectValues.partial()]) {
    for (const status of PROJECT_STATUSES) {
      assert.equal(schema.parse({ status }).status, status);
    }
    for (const status of ["Something else", "", "paused"]) {
      assert.equal(schema.safeParse({ status }).success, false);
    }
  }
});

test("MCP JSON schemas advertise Paused and the complete website status list", () => {
  for (const schema of [projectUpdateInput.shape.patch, fullProjectValues.partial()]) {
    const json = z.toJSONSchema(schema);
    const status = json.properties?.status;
    assert.ok(status && typeof status === "object");
    assert.deepEqual(status.enum, [...PROJECT_STATUSES]);
  }
});


test("project priorities match the website and exclude unsupported urgent", () => {
  for (const schema of [projectUpdateInput.shape.patch, fullProjectValues.partial()]) {
    for (const priority of PROJECT_PRIORITIES) assert.equal(schema.parse({ priority }).priority, priority);
    assert.equal(schema.safeParse({ priority: "urgent" }).success, false);
    const priority = z.toJSONSchema(schema).properties?.priority;
    assert.ok(priority && typeof priority === "object");
    assert.deepEqual(priority.enum, [...PROJECT_PRIORITIES]);
  }
});

test("global record lists reject project filters while linked lists accept them", () => {
  const input = { projectId: "5c2ffa1a-fc98-4ffb-aa5f-afe3d2433158" };
  assert.equal(globalRecordsInput.safeParse(input).success, false);
  assert.equal(recordsInput.safeParse(input).success, true);
});

test("new commitments cannot advertise or accept PAID", () => {
  const schema = commitmentCreateInput.shape.values.shape.status;
  assert.equal(schema.safeParse("PAID").success, false);
  assert.deepEqual(z.toJSONSchema(schema).enum, ["APPROVED", "PLANNED", "CANCELLED"]);
});


test("official project statuses use the requested lifecycle including ongoing updates", () => {
  assert.deepEqual(PROJECT_STATUSES, ["Planning", "Active", "Updating", "Paused", "Released", "Cancelled"]);
  assert.equal(projectUpdateInput.shape.patch.safeParse({status:"Testing"}).success, false);
  assert.equal(projectUpdateInput.shape.patch.safeParse({originalDeadline:"2026-09-01"}).success, false);
});
