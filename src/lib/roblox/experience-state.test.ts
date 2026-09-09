import assert from "node:assert/strict";
import test from "node:test";
import { getExperienceState } from "./experience-state";

test("experience tool rejects arbitrary universes before network access", async () => {
  await assert.rejects(getExperienceState("123", async () => { throw new Error("Should not fetch"); }), /watchlist/);
});
test("experience state preserves upstream identity and distinguishes public state from QA", async () => {
  const result = await getExperienceState("9560207033", async () => Response.json({ data: [{
    id: 9560207033, rootPlaceId: 123, name: "Current title", description: "Game", creator: { id: 42, name: "Studio", type: "Group" },
    playing: 12, visits: 999, created: "2026-01-01T00:00:00Z", updated: "2026-09-01T00:00:00Z", maxPlayers: 20,
  }] }));
  assert.equal(result.name, "Current title");
  assert.equal(result.currentPlayers, 12);
  assert.match(result.limitations, /not a verified publish version/);
});
test("missing metadata does not fabricate an experience", async () => {
  await assert.rejects(getExperienceState("9560207033", async () => Response.json({ data: [] })), /did not return/);
});
