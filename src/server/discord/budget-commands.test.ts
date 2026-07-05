import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  BUDGET_COMMAND_NAMES,
  paginateDiscordProjects,
  sortDiscordProjects,
  summarizePendingPayments,
  type DiscordBudgetProject,
  type DiscordPendingPayment,
} from "./budget-commands";
import { guildCommands } from "./register-commands";

function project(input: Partial<DiscordBudgetProject> & Pick<DiscordBudgetProject, "id" | "name" | "status" | "createdAt">): DiscordBudgetProject {
  return {
    id: input.id,
    name: input.name,
    status: input.status,
    createdAt: input.createdAt,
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
      ["pay", "hire", "view", "budget", "pending", "resources", "reviews", "ops"],
    );
    assert.equal(BUDGET_COMMAND_NAMES.some((name) => name.startsWith("fg_")), false);
  });

  it("registers the normal budget command names with Discord", () => {
    const names = guildCommands.map((command) => command.name);

    assert.deepEqual(names, BUDGET_COMMAND_NAMES);
    assert.equal(names.some((name) => name.startsWith("fg_")), false);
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
