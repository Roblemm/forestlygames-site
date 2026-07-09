import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  formatOnboardingErrorMessage,
  interactionUserLabel,
  isOnboardingCommandName,
  onboardingPanelPayload,
  onboardingStartPayload,
  selectActiveOnboardingProjects,
} from "./onboarding";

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

  it("only offers active non-overhead projects in the onboarding picker", () => {
    const projects = selectActiveOnboardingProjects([
      { id: "active-1", name: "Skybound", status: "Active", studioName: "Moonlit Studio", isOverhead: false },
      { id: "released-1", name: "Old Release", status: "Released", studioName: "Moonlit Studio", isOverhead: false },
      { id: "overhead-1", name: "Studio Overhead", status: "Active", studioName: "Moonlit Studio", isOverhead: true },
      { id: "active-2", name: "Bloomfall", status: "Active", studioName: "Forestly", isOverhead: false },
    ]);

    assert.deepEqual(
      projects.map((project) => project.id),
      ["active-2", "active-1"],
    );
  });

  it("recognizes all onboarding slash commands for routing", () => {
    assert.equal(isOnboardingCommandName("onboard"), true);
    assert.equal(isOnboardingCommandName("begin-agreement"), true);
    assert.equal(isOnboardingCommandName("add-here"), true);
    assert.equal(isOnboardingCommandName("remove-here"), true);
    assert.equal(isOnboardingCommandName("budget"), false);
  });

  it("derives the acting manager label from the interaction payload", () => {
    assert.equal(
      interactionUserLabel({
        member: {
          nick: "Jath",
          user: { id: "1", username: "roblemm", global_name: "Rob" },
        },
      } as never),
      "Jath",
    );
    assert.equal(
      interactionUserLabel({
        member: {
          user: { id: "1", username: "roblemm", global_name: "Rob" },
        },
      } as never),
      "Rob",
    );
    assert.equal(
      interactionUserLabel({
        user: { id: "1", username: "roblemm" },
      } as never),
      "roblemm",
    );
  });

  it("formats missing-schema onboarding errors clearly", () => {
    assert.equal(
      formatOnboardingErrorMessage(new Error('relation "project_onboardings" does not exist')),
      "The onboarding database schema is missing. Apply `drizzle/0015_onboarding_system.sql` and redeploy.",
    );
  });

  it("keeps unexpected onboarding errors readable", () => {
    assert.equal(
      formatOnboardingErrorMessage(new Error("duplicate key value violates unique constraint")),
      "duplicate key value violates unique constraint",
    );
  });
});
