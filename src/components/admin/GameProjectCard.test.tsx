import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { GameProjectCard } from "./GameProjectCard";

test("game cards separate work, tracked ads and untracked reports while preserving combined allocation", () => {
  const html = renderToStaticMarkup(<GameProjectCard project={{ id: "game", name: "Game", status: "Active", createdAt: "2026-01-01", studioSlug: "gmg", studioName: "PartnerStudio", targetDeadline: null, projectLead: null, projectBudgetAmount: "500", livePaidUsd: 100, liveOpenObligationsUsd: 25, livePlannedUsd: 0, adPaidUsd: 50, adApprovedUsd: 150, adPlannedUsd: 0, adUntrackedUsd: 950, archivedAt: null }} />);
  assert.match(html, /Game work paid/); assert.match(html, /Ad cost/); assert.match(html, /Untracked ad cost/);
  assert.match(html, /\$175\.00/); // 500 allocation - 100 work paid - 25 work open - 50 ad paid - 150 ad open
  assert.match(html, /\$950\.00/); // report-only: does not reduce the 175 remaining
  assert.match(html, /text-rose-300/);
  assert.match(html, /Allocation \(incl\. tracked ads\)/);
  assert.doesNotMatch(html, /\$775\.00/);
});
