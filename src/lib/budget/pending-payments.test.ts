import assert from "node:assert/strict";
import { describe, it } from "node:test";

import dotenv from "dotenv";
import { eq } from "drizzle-orm";

import { getDb } from "@/db";
import { commitments, payments } from "@/db/schema";
import { getDiscordBudgetProjects } from "@/lib/budget/queries";
import { replacePendingPayment } from "@/lib/budget/pending-payments";

dotenv.config({ path: ".env.local" });

describe("replacePendingPayment", () => {
  it("keeps one pending request per commitment and refreshes its values", async () => {
    const db = getDb();
    const [project] = await getDiscordBudgetProjects();
    assert.ok(project, "expected at least one project for pending-payment regression test");

    const [commitment] = await db
      .insert(commitments)
      .values({
        projectId: project.id,
        personLabel: "Pending uniqueness regression · Builder",
        amount: "125.00",
        currency: "USD",
        status: "APPROVED",
        publicCode: `PU${Date.now()}`,
        agreementNeedsReview: false,
      })
      .returning({ id: commitments.id });

    try {
      await replacePendingPayment(db, {
        commitmentId: commitment.id,
        amount: "100.00",
        paidAt: new Date("2026-07-01T12:00:00Z"),
        method: "Coffee",
      });
      await replacePendingPayment(db, {
        commitmentId: commitment.id,
        amount: "125.00",
        paidAt: new Date("2026-07-02T12:00:00Z"),
        method: "Coffee's PartnerStudio Fund",
      });

      const rows = await db.select().from(payments).where(eq(payments.commitmentId, commitment.id));
      assert.equal(rows.length, 1);
      assert.equal(rows[0]?.status, "Pending");
      assert.equal(rows[0]?.amount, "125.00");
      assert.equal(rows[0]?.method, "Coffee's PartnerStudio Fund");
    } finally {
      await db.delete(payments).where(eq(payments.commitmentId, commitment.id));
      await db.delete(commitments).where(eq(commitments.id, commitment.id));
    }
  });
});
