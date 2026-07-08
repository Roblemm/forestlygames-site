import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { onboardingPanelPayload, onboardingStartPayload } from "./onboarding";

describe("onboarding panel responses", () => {
  it("returns the onboarding panel as an ephemeral response for the manager", () => {
    const panel = onboardingPanelPayload({
      onboardingId: "onb_123",
      personId: "user_123",
      personLabel: "Jordan",
      projectName: "Skybound",
      role: "Scripter",
      agreementDone: false,
      channelAccessDone: false,
    });

    const payload = onboardingStartPayload(panel);
    const serialized = JSON.stringify(payload);

    assert.equal(payload.flags, 64);
    assert.equal(serialized.includes("Manager Logs"), false);
    assert.equal(serialized.includes("Live panel"), false);
    assert.equal(serialized.includes("/begin-agreement"), true);
  });
});
