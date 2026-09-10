import assert from "node:assert/strict";
import { test } from "node:test";
import { __discordRouteTestHooks } from "./handler";
import { ONBOARDING_CONFIG, type RawInteraction } from "@/server/discord/onboarding";
test("Coffee and owners can confirm payouts, ordinary hires and managers cannot", () => {
  const interaction = (roles: string[]) => ({ member: { roles } }) as RawInteraction;
  const can = __discordRouteTestHooks.canConfirmCoffeePayout;
  assert.equal(can("584679506938429443", interaction([])), true);
  assert.equal(can("owner", interaction([ONBOARDING_CONFIG.ownerRoleId])), true);
  assert.equal(can("hire", interaction([])), false);
  assert.equal(can(null, interaction([ONBOARDING_CONFIG.ownerRoleId])), false);
  assert.equal(can("manager", interaction([ONBOARDING_CONFIG.managerRoleId])), false);
  assert.equal(can("pm", interaction([ONBOARDING_CONFIG.programManagerRoleId])), false);
});
