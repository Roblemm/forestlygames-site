import assert from "node:assert/strict";
import { test } from "node:test";

import { ONBOARDING_CONFIG } from "@/server/discord/onboarding";
import { __discordRouteTestHooks } from "./handler";

const handle = __discordRouteTestHooks.handleSlashCommand;
type Commitment = Awaited<ReturnType<NonNullable<Parameters<typeof handle>[2]>["getDiscordCommitments"]>>[number];

for (const search of ["", "Builder"]) {
  for (const count of [0, 1, 2]) {
    test(`/initiate with ${count} matches and ${search ? "a search" : "no search"} requires selection`, async () => {
      const rows = Array.from({ length: count }, (_, index) => ({
        id: `commitment-${index}`, personLabel: `Builder ${index}`, projectName: "Test project",
        remaining: 100, pending: 0, status: "APPROVED", agreementNeedsReview: false, dueDate: null,
      } as Commitment));
      const payload = await handle({
        type: 2, id: "test", token: "test", channel_id: "test-channel",
        member: { user: { id: "manager" }, roles: [ONBOARDING_CONFIG.managerRoleId] },
        data: { name: "initiate", options: [{ name: "search", type: 3, value: search }] },
      }, { assetBase: null, userId: "manager", channelId: "test-channel" }, {
        getDiscordCommitments: async (options) => {
          assert.equal(options?.search, search || undefined);
          return rows;
        },
      });
      if (!count) {
        assert.equal(payload.embeds?.[0]?.title, "No matching commitment");
        return;
      }
      assert.equal(payload.flags, 64);
      const picker = payload.components?.[0]?.components?.[0];
      assert.equal(picker?.custom_id, "initiate:select");
      assert.ok(picker && "options" in picker);
      assert.equal(picker.options?.length, count);
      assert.equal(picker.options?.[0]?.value, rows[0].id);
    });
  }
}
