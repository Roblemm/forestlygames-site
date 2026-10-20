import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  agreementDeadlineField,
  agreementReviewPromptPayload,
  buildAgreementReviewChoice,
  buildAgreementThreadName,
  buildAgreementTermsModal,
  formatOnboardingErrorMessage,
  interactionUserLabel,
  isOnboardingCommandName,
  isAllowedThreadAccessTarget,
  onboardingLogPanelMessage,
  onboardingPanelPayload,
  onboardingAddMemberPromptPayload,
  onboardingStartPayload,
  onboardingThreadWelcomePayload,
  ONBOARDING_CONFIG,
  parseAgreementReviewChoice,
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

  it("builds a pm-log onboarding message that pings the creator", () => {
    const panel = onboardingPanelPayload({
      onboardingId: "onb_123",
      personId: "user_123",
      personLabel: "Jordan",
      projectName: "Skybound",
      role: null,
      agreementDone: false,
      channelAccessDone: false,
    });

    const payload = onboardingLogPanelMessage({
      managerId: "manager_123",
      panel,
    });

    assert.equal(payload.content, "<@manager_123>");
    assert.deepEqual(payload.allowed_mentions, { users: ["manager_123"] });
    assert.deepEqual(payload.embeds, panel.embeds);
    assert.deepEqual(payload.components, panel.components);
  });

  it("builds the bot-created onboarding thread welcome and role mentions", () => {
    const payload = onboardingThreadWelcomePayload({
      onboardingId: "onb_123",
      personId: "hire_123",
      personLabel: "Jordan",
      ownerRoleId: "owner_role",
    });

    assert.equal(payload.welcome.embeds?.[0]?.title, "Welcome to the channel");
    assert.equal(payload.welcome.allowed_mentions?.users?.[0], "hire_123");
    assert.equal(payload.welcome.components, undefined);
    assert.equal(JSON.stringify(payload.welcome).includes("PayPal, Wise, crypto via Solana, or Robux through a Roblox Group"), true);
    assert.equal(JSON.stringify(payload.welcome).includes("Do you have PayPal, Wise, a Solana wallet, or access to receive Robux through a Roblox Group?"), true);
    assert.equal(payload.mentions.content, `<@&${ONBOARDING_CONFIG.programManagerMentionRoleId}> <@&owner_role>`);
    assert.deepEqual(payload.mentions.allowed_mentions, {
      roles: [ONBOARDING_CONFIG.programManagerMentionRoleId, "owner_role"],
    });
    assert.equal(payload.controls.content, "Managers: use these controls to start the agreement or add another member.");
    assert.equal(JSON.stringify(payload.controls).includes("onb:begin:onb_123"), true);
    assert.equal(JSON.stringify(payload.controls).includes("onb:addmember:onb_123"), true);
  });

  it("keeps the manager panel focused on refresh only", () => {
    const panel = onboardingPanelPayload({
      onboardingId: "onb_123",
      personId: "user_123",
      personLabel: "Jordan",
      projectName: "Skybound",
      role: null,
      agreementDone: false,
      channelAccessDone: false,
      agreementThreadId: "thread_123",
    });

    const serialized = JSON.stringify(panel);
    assert.equal(serialized.includes("onb:addmember:"), false);
    assert.equal(serialized.includes("onb:refresh:onb_123"), true);
  });

  it("opens a searchable user picker for adding members", () => {
    const payload = onboardingAddMemberPromptPayload({ onboardingId: "onb_123", threadId: "thread_123" });

    assert.equal(payload.flags, 64);
    assert.equal(JSON.stringify(payload).includes("onb:addmemberpick:onb_123"), true);
    assert.equal(JSON.stringify(payload).includes("Search and select a Discord user"), true);
  });

  it("only offers active non-overhead projects in the onboarding picker", () => {
    const projects = selectActiveOnboardingProjects([
      { id: "active-1", name: "Skybound", status: "Active", studioName: "Moonlit Studio", isOverhead: false },
      { id: "released-1", name: "Old Release", status: "Released", studioName: "Moonlit Studio", isOverhead: false },
      { id: "updating-1", name: "ASMR", status: "Updating", studioName: "Moonlit Studio", isOverhead: false },
      { id: "paused-1", name: "Paused game", status: "Paused", studioName: "Moonlit Studio", isOverhead: false },
      { id: "overhead-1", name: "Studio Overhead", status: "Active", studioName: "Moonlit Studio", isOverhead: true },
      { id: "active-2", name: "Bloomfall", status: "Active", studioName: "Forestly", isOverhead: false },
    ]);

    assert.deepEqual(
      projects.map((project) => project.id),
      ["updating-1", "active-2", "active-1"],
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

  it("allows add-here and remove-here in project, agreement, and create-private threads", () => {
    assert.equal(
      isAllowedThreadAccessTarget({
        threadParentId: "project-thread-parent",
        parentParentId: ONBOARDING_CONFIG.gmgCategoryId,
      }),
      true,
    );
    assert.equal(
      isAllowedThreadAccessTarget({
        threadParentId: ONBOARDING_CONFIG.termsChannelId,
        parentParentId: null,
      }),
      true,
    );
    assert.equal(
      isAllowedThreadAccessTarget({
        threadParentId: ONBOARDING_CONFIG.createPrivateChannelId,
        parentParentId: null,
      }),
      true,
    );
    assert.equal(
      isAllowedThreadAccessTarget({
        threadParentId: "some-other-channel",
        parentParentId: "some-other-category",
      }),
      false,
    );
  });

  it("builds agreement thread names from the onboarded person and role", () => {
    assert.equal(
      buildAgreementThreadName("Jordan", "Scripter"),
      "Jordan - Scripter",
    );
  });

  it("round-trips the agreement review choice before terms are entered", () => {
    const value = buildAgreementReviewChoice("open-role-123", "review_done");
    assert.equal(value, "open-role-123:d");
    assert.deepEqual(parseAgreementReviewChoice(value), {
      line: "open-role-123",
      reviewDefault: "review_done",
    });
  });

  it("defaults the agreement review prompt to needs review with an explicit override", () => {
    const payload = agreementReviewPromptPayload({
      onboardingId: "onb_123",
      personLabel: "Jordan",
      projectName: "Skybound",
      line: "new",
      lineLabel: "New budget line",
    });
    const serialized = JSON.stringify(payload);

    assert.equal(payload.flags, 64);
    assert.equal(serialized.includes("Needs review"), true);
    assert.equal(serialized.includes("Review done"), true);
    assert.equal(serialized.includes("onb:agrreview:onb_123:new:r"), true);
    assert.equal(serialized.includes("onb:agrreview:onb_123:new:d"), true);
  });

  it("shows the project due date in the agreement deadline field when available", async () => {
    assert.deepEqual(agreementDeadlineField("2026-08-15"), {
      label: "Deadline (project due 2026-08-15)",
      placeholder: "Enter YYYY-MM-DD",
    });

    const modal = await buildAgreementTermsModal(
      "onb:agrreview:onb_123:new:r",
      { data: { values: ["new:r"] } } as never,
      { projectDueDate: "2026-08-15" },
    );
    const deadlineField = modal.components.flatMap((row) => row.components).find((field) => field.custom_id === "due_date");

    assert.equal(deadlineField?.custom_id, "due_date");
    assert.equal(deadlineField?.label, "Deadline (project due 2026-08-15)");
    assert.equal(deadlineField?.placeholder, "Enter YYYY-MM-DD");
  });
});
