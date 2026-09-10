import assert from "node:assert/strict";
import { test } from "node:test";
import * as z from "zod/v4";
import { fullProjectValues, projectUpdateInput } from "./forestly-ops-contract";
import { PROJECT_STATUSES } from "./ops/project-status";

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
    assert.deepEqual(json.properties?.status.enum, [...PROJECT_STATUSES]);
  }
});
