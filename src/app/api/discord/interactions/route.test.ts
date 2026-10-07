import assert from "node:assert/strict";
import { describe, it } from "node:test";

import dotenv from "dotenv";
import { eq } from "drizzle-orm";

import { getDb } from "@/db";
import { commitments, payments } from "@/db/schema";
import { getDiscordBudgetProjects, getOpenCommitmentsForProject } from "@/lib/budget/queries";
import { getDiscordCommitments } from "@/lib/budget/queries/discord-studio";
import { __discordRouteTestHooks } from "./handler";

dotenv.config({ path: ".env.local" });

describe("pay wizard", () => {
  it("renders the payment-method step for a public commitment code", async () => {
    const projects = await getDiscordBudgetProjects();
    let publicCode: string | null = null;

    for (const project of projects) {
      const open = await getOpenCommitmentsForProject(project.id);
      const match = open.find((item) => item.publicCode);
      if (match?.publicCode) {
        publicCode = match.publicCode;
        break;
      }
    }

    assert.ok(publicCode, "expected at least one open commitment with a public code");

    const payload = await __discordRouteTestHooks.payMethodStep(
      { assetBase: null, userId: "test-user" },
      publicCode,
    );

    assert.match(String(payload.embeds?.[0]?.title ?? ""), /Pay/);
    assert.match(String(payload.embeds?.[0]?.title ?? ""), /Pick a method/);
    assert.match(String(payload.components?.[0]?.components?.[0]?.custom_id ?? ""), /^pay:next_method:/);
  });
});

describe("hire wizard helpers", () => {
  it("round-trips hire type and review selections with compact values", () => {
    const raw = __discordRouteTestHooks.hireTypeSelectionValue("budget_item", "review_done");
    assert.equal(raw, "b:d");
    assert.deepEqual(__discordRouteTestHooks.parseHireTypeSelection(raw), {
      commitmentType: "budget_item",
      reviewDefault: "review_done",
    });
  });

  it("round-trips hire modal custom ids with open budget item context", () => {
    const customId = __discordRouteTestHooks.buildHireModalCustomId({
      projectId: "project-123",
      currency: "ROBUX",
      openRoleId: "role-456",
      commitmentType: "person_hire",
      reviewDefault: "needs_review",
    });

    assert.deepEqual(__discordRouteTestHooks.parseHireModalCustomId(customId), {
      projectId: "project-123",
      currency: "ROBUX",
      openRoleId: "role-456",
      commitmentType: "person_hire",
      reviewDefault: "needs_review",
    });
  });
});

describe("pending commitment handling", () => {
  it("clears pending payment rows when a commitment is moved out of pending", async () => {
    const db = getDb();
    const [project] = await getDiscordBudgetProjects();
    assert.ok(project, "expected at least one project for pending-payment regression test");

    const publicCode = `TP${Date.now()}`;
    const [commitment] = await db.insert(commitments).values({
      projectId: project.id,
      personLabel: "Pending Regression · Builder",
      amount: "125.00",
      currency: "USD",
      status: "APPROVED",
      publicCode,
      agreementNeedsReview: false,
    }).returning({ id: commitments.id });

    try {
      await db.insert(payments).values({
        commitmentId: commitment.id,
        amount: "125.00",
        status: "Pending",
        paidAt: new Date(),
      });

      const before = await getDiscordCommitments({ search: publicCode, limit: 20 });
      assert.equal(before[0]?.pending, 125);

      await __discordRouteTestHooks.clearPendingPaymentsForCommitment(commitment.id);

      const after = await getDiscordCommitments({ search: publicCode, limit: 20 });
      assert.equal(after[0]?.pending, 0);
    } finally {
      await db.delete(payments).where(eq(payments.commitmentId, commitment.id));
      await db.delete(commitments).where(eq(commitments.id, commitment.id));
    }
  });

  it("shows a pending-commitment selector on the pending payments panel", async () => {
    const db = getDb();
    const [project] = await getDiscordBudgetProjects();
    assert.ok(project, "expected at least one project for pending-panel regression test");

    const publicCode = `TP${Date.now()}B`;
    const [commitment] = await db.insert(commitments).values({
      projectId: project.id,
      personLabel: "Pending Panel · Scripter",
      amount: "75.00",
      currency: "USD",
      status: "APPROVED",
      publicCode,
      agreementNeedsReview: false,
    }).returning({ id: commitments.id });

    try {
      await db.insert(payments).values({
        commitmentId: commitment.id,
        amount: "75.00",
        status: "Pending",
        paidAt: new Date(),
      });

      const payload = await __discordRouteTestHooks.pendingPaymentsView({
        assetBase: null,
        userId: "test-user",
      });

      const selectRow = payload.components?.find((row) =>
        row.components.some((component) => component.type === 3 && component.custom_id === "commitment:select"),
      );

      assert.ok(selectRow, "expected pending payments view to expose a commitment picker");
      const selectComponent = selectRow.components.find((component) => component.type === 3);
      assert.ok(selectComponent && "options" in selectComponent && Array.isArray(selectComponent.options));
      assert.equal(selectComponent.options.length > 0, true);
      assert.equal(JSON.stringify(payload).includes("Mark another pending"), true);
    } finally {
      await db.delete(payments).where(eq(payments.commitmentId, commitment.id));
      await db.delete(commitments).where(eq(commitments.id, commitment.id));
    }
  });

  it("dedupes and aggregates the pending selector when one commitment has multiple pending rows", () => {
    const rows = __discordRouteTestHooks.aggregatePendingCommitmentRows([
      {
        id: "pay-1",
        projectId: "project-1",
        projectName: "Alpha",
        studioName: "FG",
        commitmentId: "commitment-1",
        currency: "USD",
        commitmentStatus: "APPROVED",
        publicCode: "FG101",
        personLabel: "Braaza - Builder",
        amount: 100,
        status: "Pending",
        paidAt: new Date("2026-07-13T00:00:00Z"),
        method: "Coffee",
        reference: null,
        notes: "PayPal: paypal.me/braaza",
      },
      {
        id: "pay-2",
        projectId: "project-1",
        projectName: "Alpha",
        studioName: "FG",
        commitmentId: "commitment-1",
        currency: "USD",
        commitmentStatus: "APPROVED",
        publicCode: "FG101",
        personLabel: "Braaza - Builder",
        amount: 50,
        status: "Pending",
        paidAt: new Date("2026-07-13T01:00:00Z"),
        method: "Coffee",
        reference: null,
        notes: "Wise: braaza@example.com",
      },
    ]);

    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.commitmentId, "commitment-1");
    assert.equal(rows[0]?.amount, 150);
  });

  it("only allows approved or planned commitments to enter pending selection mode", () => {
    assert.equal(__discordRouteTestHooks.canMarkCommitmentPending("APPROVED", 100), true);
    assert.equal(__discordRouteTestHooks.canMarkCommitmentPending("PLANNED", 100), true);
    assert.equal(__discordRouteTestHooks.canMarkCommitmentPending("PAID", 100), false);
    assert.equal(__discordRouteTestHooks.canMarkCommitmentPending("CANCELLED", 100), false);
  });
});

describe("budget view payload", () => {
  it("uses valid unicode emoji on shared budget navigation buttons", async () => {
    const payload = __discordRouteTestHooks.sanitizePayload(
      await __discordRouteTestHooks.budgetListView(0, {
        assetBase: null,
        userId: "test-user",
      }),
    );

    const emojiNames = (payload.components ?? [])
      .flatMap((row) => row.components)
      .map((component) => ("emoji" in component ? component.emoji?.name ?? null : null))
      .filter(Boolean);

    assert.deepEqual(emojiNames, ["🌲", "🔎", "📊", "⏳", "⏰", "🪶"]);
  });
});

describe("payment initiation payload", () => {
  it("renders the three-step payment initiation copy", () => {
    const payload = __discordRouteTestHooks.buildPaymentInitiationMessage(
      { assetBase: null, userId: "owner-user", channelId: "channel-1" },
      {
        id: "commitment-1",
        publicCode: "FG123",
        studioName: "Forestly",
        filledOpenRoleName: null,
        currency: "USD",
        notes: null,
        createdAt: new Date("2026-07-13T00:00:00Z"),
        projectId: "project-1",
        projectName: "Alpha",
        personLabel: "Jath - Builder",
        amount: 125,
        paid: 0,
        pending: 0,
        remaining: 125,
        status: "APPROVED",
        agreementNeedsReview: false,
        dueDate: null,
      },
      {
        id: "init-1",
        commitmentId: "commitment-1",
        projectId: "project-1",
        channelId: "channel-1",
        messageId: null,
        hireDiscordUserId: "hire-user",
        hireDisplayName: "Jath",
        initiatedByDiscordUserId: "owner-user",
        hireProvidedAt: null,
        hirePaymentDetails: null,
        ownerApprovedAt: null,
        ownerApprovedByDiscordUserId: null,
        coffeeNotifiedAt: null,
        coffeePaidAt: null,
        coffeePaidByDiscordUserId: null,
        ownerNotifiedAt: null,
        ownerCompletedAt: null,
        ownerCompletedByDiscordUserId: null,
        status: "awaiting_hire",
        createdAt: new Date("2026-07-13T00:00:00Z"),
        updatedAt: new Date("2026-07-13T00:00:00Z"),
      },
    );

    const serialized = JSON.stringify(payload);
    assert.equal(serialized.includes("Enter payment details"), true);
    assert.equal(serialized.includes("Owner approve"), true);
    assert.equal(serialized.includes("Mark payment complete"), true);
    assert.equal(serialized.includes("Live payment status"), true);

    const instructions = __discordRouteTestHooks.paymentInitiationInstructionsMessage(
      { assetBase: null, userId: "owner-user", channelId: "channel-1" },
      {
        id: "init-1",
        commitmentId: "commitment-1",
        projectId: "project-1",
        channelId: "channel-1",
        messageId: null,
        hireDiscordUserId: "hire-user",
        hireDisplayName: "Jath",
        initiatedByDiscordUserId: "owner-user",
        hireProvidedAt: null,
        hirePaymentDetails: null,
        ownerApprovedAt: null,
        ownerApprovedByDiscordUserId: null,
        coffeeNotifiedAt: null,
        coffeePaidAt: null,
        coffeePaidByDiscordUserId: null,
        ownerNotifiedAt: null,
        ownerCompletedAt: null,
        ownerCompletedByDiscordUserId: null,
        status: "awaiting_hire",
        createdAt: new Date("2026-07-13T00:00:00Z"),
        updatedAt: new Date("2026-07-13T00:00:00Z"),
      },
    );
    const instructionText = JSON.stringify(instructions);
    assert.equal(instructionText.includes("permanent payout guide"), true);
    assert.equal(instructionText.includes("supported methods shown"), true);
  });

  it("renders the pending board summary with payment info and thread details", async () => {
    const payload = await __discordRouteTestHooks.pendingPaymentsBoardPayload({
      assetBase: null,
      userId: "owner-user",
    });

    const serialized = JSON.stringify(payload);
    assert.equal(serialized.includes("Pending payments board"), true);
    assert.equal(serialized.includes("Payment info") || serialized.includes("No pending payments right now"), true);
  });
});
