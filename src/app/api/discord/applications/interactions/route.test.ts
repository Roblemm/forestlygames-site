import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { __applicationRouteTestHooks } from "./handler";

describe("application rename role prompts", () => {
  it("builds a required role modal for panel rename", () => {
    const modal = __applicationRouteTestHooks.buildRenameRoleModal({ source: "panel", required: true });
    const input = modal.components[0]?.components[0];

    assert.equal(modal.custom_id, "app:rename_modal:panel:required");
    assert.equal(input?.label, "Role");
    assert.equal(input?.required, true);
    assert.equal(input?.min_length, 1);
  });

  it("builds an optional role modal for slash rename", () => {
    const modal = __applicationRouteTestHooks.buildRenameRoleModal({ source: "command", required: false });
    const input = modal.components[0]?.components[0];

    assert.equal(modal.custom_id, "app:rename_modal:command:optional");
    assert.equal(input?.label, "Role (optional)");
    assert.equal(input?.required, false);
    assert.match(String(input?.placeholder ?? ""), /Leave blank/i);
  });

  it("parses rename modal ids and trims submitted values", () => {
    assert.deepEqual(
      __applicationRouteTestHooks.parseRenameModalCustomId("app:rename_modal:panel:required"),
      { source: "panel", required: true },
    );
    assert.equal(
      __applicationRouteTestHooks.modalValue(
        {
          type: 5,
          token: "t",
          data: {
            custom_id: "app:rename_modal:command:optional",
            components: [
              {
                components: [
                  { type: 4, custom_id: "role", value: "  Builder  " },
                ],
              },
            ],
          },
        },
        "role",
      ),
      "Builder",
    );
  });
});

describe("application tier rating prompts", () => {
  it("builds a tier rating modal for missing ratings", () => {
    const modal = __applicationRouteTestHooks.buildTierRatingModal(2);
    const input = modal.components[0]?.components[0];

    assert.equal(modal.custom_id, "app:tier_rating:2");
    assert.equal(modal.title, "Tier 2 rating");
    assert.equal(input?.label, "Rating (1-10)");
    assert.equal(input?.required, true);
  });

  it("parses valid tier rating modal ids", () => {
    assert.equal(__applicationRouteTestHooks.parseTierRatingModalCustomId("app:tier_rating:1"), 1);
    assert.equal(__applicationRouteTestHooks.parseTierRatingModalCustomId("app:tier_rating:3"), 3);
    assert.equal(__applicationRouteTestHooks.parseTierRatingModalCustomId("app:tier_rating:4"), null);
  });

  it("routes review actions through the immediate response path", () => {
    assert.equal(__applicationRouteTestHooks.isImmediateReviewButton("app:rate:7"), true);
    assert.equal(__applicationRouteTestHooks.isImmediateReviewButton("app:tier:2"), true);
    assert.equal(__applicationRouteTestHooks.isImmediateReviewButton("app:accept"), false);
    assert.equal(__applicationRouteTestHooks.isImmediateReviewCommand("rate"), true);
    assert.equal(__applicationRouteTestHooks.isImmediateReviewCommand("tier"), true);
    assert.equal(__applicationRouteTestHooks.isImmediateReviewCommand("review"), true);
    assert.equal(__applicationRouteTestHooks.isImmediateReviewCommand("rename"), false);
  });
});
