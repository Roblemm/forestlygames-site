import assert from "node:assert/strict";
import test from "node:test";

import * as archive from "./message-archive";

test("catch-up continues after one channel fails", async () => {
  assert.equal(typeof archive.runArchiveBatch, "function");

  const attempted: string[] = [];
  const result = await archive.runArchiveBatch(["healthy", "unavailable", "next"], 2, async (channelId) => {
    attempted.push(channelId);
    if (channelId === "unavailable") throw new Error("Discord fetch timed out");
    return channelId.length;
  });

  assert.deepEqual(attempted.sort(), ["healthy", "next", "unavailable"]);
  assert.equal(result.imported, "healthy".length + "next".length);
  assert.deepEqual(result.failures, [{ id: "unavailable", error: "Discord fetch timed out" }]);
});
