import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  BUDGET_COMMAND_NAMES,
  formatCommitmentListItem,
  formatDiscordProjectLabel,
  paginateDiscordProjects,
  sortProjectsByAdminOrder,
  sortDiscordProjects,
  summarizePendingPayments,
  type DiscordBudgetProject,
  type DiscordCommitmentListItem,
  type DiscordPendingPayment,
} from "./budget-commands";
import { guildCommands } from "./register-commands";

function project(input: Partial<DiscordBudgetProject> & Pick<DiscordBudgetProject, "id" | "name" | "status" | "createdAt">): DiscordBudgetProject {
  return {
    id: input.id,
    name: input.name,
    status: input.status,
    createdAt: input.createdAt,
    isOverhead: input.isOverhead ?? false,
    studioSlug: input.studioSlug ?? "gmg",
    studioName: input.studioName ?? "Moonlit Studio",
    targetDeadline: input.targetDeadline ?? null,
    budget: input.budget ?? 0,
    paid: input.paid ?? 0,
    openCommitments: input.openCommitments ?? 0,
    pendingPayments: input.pendingPayments ?? 0,
    remaining: input.remaining ?? 0,
  };
}

describe("budget command names", () => {
  it("uses normal slash command names without fg prefixes", () => {
    assert.deepEqual(
      BUDGET_COMMAND_NAMES,
      ["pay", "hire", "commitments", "commitment", "pending", "paid", "project", "projects", "view", "budget", "resources", "reviews", "onboard", "begin-agreement", "initiate", "add-here", "remove-here", "ops"],
    );
    assert.equal(BUDGET_COMMAND_NAMES.some((name) => name.startsWith("fg_")), false);
  });

  it("registers the normal budget command names with Discord", () => {
    const names = guildCommands.map((command) => command.name);

    assert.deepEqual(names, BUDGET_COMMAND_NAMES);
    assert.equal(names.some((name) => name.startsWith("fg_")), false);
  });

  it("does not ask users for internal commitment codes", () => {
    const publicCommands = guildCommands.filter((command) =>
      ["commitments", "commitment", "pending", "paid"].includes(command.name),
    );
    const serialized = JSON.stringify(publicCommands).toLowerCase();

    assert.equal(serialized.includes('"code"'), false);
    assert.equal(serialized.includes("commitment code"), false);
    assert.equal(serialized.includes("c034"), false);
  });

  it("opens /commitments as a panel instead of asking for slash-command filters", () => {
    const commitments = guildCommands.find((command) => command.name === "commitments");

    assert.ok(commitments);
    assert.deepEqual(commitments.options ?? [], []);
  });

  it("leaves onboarding commands visible by default and relies on handler auth", () => {
    const onboardingCommands = guildCommands.filter((command) =>
      ["onboard", "begin-agreement", "add-here", "remove-here"].includes(command.name),
    );

    assert.equal(onboardingCommands.length, 4);
    for (const command of onboardingCommands) {
      assert.equal("default_member_permissions" in command, false);
    }
  });

  it("never asks onboarding users for an internal project id", () => {
    const onboard = guildCommands.find((command) => command.name === "onboard");

    assert.ok(onboard);
    const optionNames = (onboard.options ?? []).map((option) => option.name);
    assert.equal(optionNames.includes("project_id"), false);
  });
});

describe("budget project sorting", () => {
  it("matches admin order: status bucket first, cancelled last, newest within the same status", () => {
    const sorted = sortDiscordProjects([
      project({ id: "cancelled-new", name: "Cancelled New", status: "Cancelled", createdAt: "2026-07-04T10:00:00.000Z" }),
      project({ id: "active-old", name: "Active Old", status: "Active", createdAt: "2026-07-01T10:00:00.000Z" }),
      project({ id: "active-new", name: "Active New", status: "Active", createdAt: "2026-07-03T10:00:00.000Z" }),
      project({ id: "released", name: "Released", status: "Released", createdAt: "2026-07-05T10:00:00.000Z" }),
      project({ id: "planning", name: "Planning", status: "Planning", createdAt: "2026-07-02T10:00:00.000Z" }),
    ]);

    assert.deepEqual(
      sorted.map((row) => row.id),
      ["planning", "active-new", "active-old", "released", "cancelled-new"],
    );
  });

  it("keeps filtered project subsets in the same admin order", () => {
    const ordered = sortProjectsByAdminOrder(
      [
        project({ id: "active-old", name: "Active Old", status: "Active", createdAt: "2026-07-01T10:00:00.000Z" }),
        project({ id: "cancelled-new", name: "Cancelled New", status: "Cancelled", createdAt: "2026-07-04T10:00:00.000Z" }),
        project({ id: "planning", name: "Planning", status: "Planning", createdAt: "2026-07-02T10:00:00.000Z" }),
      ],
      ["planning", "active-new", "active-old", "released", "cancelled-new"],
    );

    assert.deepEqual(
      ordered.map((row) => row.id),
      ["planning", "active-old", "cancelled-new"],
    );
  });
});

describe("budget project pagination", () => {
  it("clamps page indexes and exposes previous and next state", () => {
    const rows = Array.from({ length: 7 }, (_, index) =>
      project({
        id: `p${index + 1}`,
        name: `Project ${index + 1}`,
        status: "Active",
        createdAt: `2026-07-0${index + 1}T10:00:00.000Z`,
      }),
    );

    assert.deepEqual(
      paginateDiscordProjects(rows, 0, 3),
      {
        page: 0,
        pageSize: 3,
        totalPages: 3,
        totalItems: 7,
        hasPrev: false,
        hasNext: true,
        items: rows.slice(0, 3),
      },
    );

    const last = paginateDiscordProjects(rows, 99, 3);
    assert.equal(last.page, 2);
    assert.equal(last.hasPrev, true);
    assert.equal(last.hasNext, false);
    assert.deepEqual(last.items, rows.slice(6, 7));
  });
});

describe("budget project labels", () => {
  it("marks overhead projects so they are visible in Discord project pickers", () => {
    assert.equal(
      formatDiscordProjectLabel(project({ id: "overhead", name: "Studio Overhead", status: "Active", createdAt: "2026-07-05T10:00:00.000Z", isOverhead: true })),
      "Studio Overhead (Overhead)",
    );
  });
});

describe("pending payment summaries", () => {
  it("includes only pending payments and totals them by current rows", () => {
    const rows: DiscordPendingPayment[] = [
      { id: "pending-1", projectName: "Alpha", personLabel: "Coffee - Builder", amount: 100, status: "Pending", paidAt: "2026-07-04T10:00:00.000Z", method: "Coffee" },
      { id: "recorded-1", projectName: "Alpha", personLabel: "Coffee - Builder", amount: 50, status: "Recorded", paidAt: "2026-07-04T11:00:00.000Z", method: "Coffee" },
      { id: "pending-2", projectName: "Beta", personLabel: "Jath - Scripter", amount: 25, status: "Pending", paidAt: "2026-07-05T10:00:00.000Z", method: null },
    ];

    assert.deepEqual(summarizePendingPayments(rows), {
      count: 2,
      total: 125,
      rows: [rows[0], rows[2]],
    });
  });
});

describe("stacked commitment rows", () => {
  it("formats commitments without exposing internal public codes", () => {
    const item: DiscordCommitmentListItem = {
      id: "commitment-1",
      publicCode: "C034",
      projectName: "Squeeze Lemons Till Mad Rich Clicker",
      personLabel: "GhostLegend - Scripter",
      amount: 300,
      paid: 300,
      pending: 0,
      remaining: 0,
      status: "PAID",
      agreementNeedsReview: false,
      dueDate: null,
    };

    const formatted = formatCommitmentListItem(item);

    assert.equal(formatted.includes("C034"), false);
    assert.equal(formatted.includes("commitment-1"), false);
    assert.match(formatted, /\*\*PAID\*\*/);
    assert.match(formatted, /\*\*\$300\.00\*\*/);
    assert.match(formatted, /GhostLegend - Scripter/);
    assert.match(formatted, /Squeeze Lemons Till Mad Rich Clicker/);
  });
});
