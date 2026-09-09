import { Pool, neonConfig, type PoolClient } from "@neondatabase/serverless";
import WebSocket from "ws";
import { randomUUID } from "node:crypto";
import { cents, parseAmount } from "./money";

neonConfig.webSocketConstructor = WebSocket;
export type PaymentValues = {
  amount: string;
  paidAt: string;
  method: string | null;
  reference: string | null;
  notes: string | null;
  status: "Recorded" | "Pending";
};
export type PaymentMutation = {
  kind: "create" | "update" | "delete";
  paymentId: string;
  commitmentId: string;
  projectId: string;
  actorLabel: string;
  actorUserId: string | null;
  values?: PaymentValues;
  expected?: string;
  expectedRemaining?: number;
  requestKey?: string;
  initiationId?: string;
  /** MCP uses the existing audit log as its idempotency ledger; no finance migration required. */
  auditRequest?: Record<string, unknown>;
  expectedCurrency?: string;
  reason?: string;
};
/** Public columns used to detect stale edit forms without trusting their values as authority. */
export function paymentVersion(row: {
  amount: string;
  status: string;
  paidAt: Date | string;
  method: string | null;
  reference: string | null;
  notes: string | null;
}) {
  return JSON.stringify([
    row.amount,
    row.status,
    new Date(row.paidAt).toISOString(),
    row.method,
    row.reference,
    row.notes,
  ]);
}

/** Shared atomic payment writer. Callers authorize projectId before entering; we verify ownership again under lock. */
export async function mutatePayment(
  input: PaymentMutation,
  connectionString = process.env.DATABASE_URL,
) {
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  if (!/^[0-9a-f-]{36}$/i.test(input.paymentId))
    throw new Error("Invalid payment request. Reopen the form.");
  const pool = new Pool({ connectionString });
  const client = await pool.connect();
  try {
    return await runPaymentMutation(input, client);
  } finally {
    client.release();
    await pool.end();
  }
}

export async function runPaymentMutation(
  input: PaymentMutation,
  client: Pick<PoolClient, "query">,
) {
  try {
    await client.query("BEGIN");
    const parent = (
      await client.query("SELECT * FROM commitments WHERE id=$1 FOR UPDATE", [
        input.commitmentId,
      ])
    ).rows[0];
    if (!parent || parent.project_id !== input.projectId)
      throw new Error("Payment does not belong to this project.");
    const v = input.values;
    if (v) {
      v.amount = parseAmount(v.amount, true);
      if (!["Recorded", "Pending"].includes(v.status))
        throw new Error("Invalid payment status.");
      if (!Number.isFinite(new Date(v.paidAt).getTime()))
        throw new Error("Invalid payment date.");
    }
    const requestKey =
      input.requestKey ?? (input.kind === "create" ? input.paymentId : null);
    const payload = JSON.stringify({
      commitmentId: input.commitmentId,
      values: input.values ?? null,
    });
    if (input.auditRequest) {
      if (!requestKey) throw new Error("An audited request ID is required.");
      const prior = (await client.query("SELECT event_type,metadata->'request'=$2::jsonb AS matches,after FROM admin_activity_log WHERE id=$1", [requestKey, JSON.stringify(input.auditRequest)])).rows[0];
      if (prior) {
        if (!prior.matches || !prior.event_type.startsWith("payment_")) throw new Error("Request ID was already used for a different operation.");
        await client.query("COMMIT");
        return { replayed: true, payment: prior.after };
      }
      if (parent.currency !== input.expectedCurrency) throw new Error("Agreement currency changed. Read it again before writing.");
    }
    if (requestKey && !input.auditRequest) {
      const prior = (
        await client.query("SELECT payload FROM payment_requests WHERE id=$1", [
          requestKey,
        ])
      ).rows[0];
      if (prior) {
        if (
          JSON.stringify(prior.payload) !== JSON.stringify(JSON.parse(payload))
        ) {
          // JSONB does not preserve key order.
          if (
            prior.payload.commitmentId !== input.commitmentId ||
            Object.entries(input.values ?? {}).some(
              ([key, value]) => prior.payload.values?.[key] !== value,
            )
          )
            throw new Error(
              "This request was already saved. Reopen the form to make another change.",
            );
        }
        await client.query("COMMIT");
        return;
      }
    }
    const old = (
      await client.query("SELECT * FROM payments WHERE id=$1 FOR UPDATE", [
        input.paymentId,
      ])
    ).rows[0];
    if (old && old.commitment_id !== input.commitmentId)
      throw new Error("Payment does not belong to this agreement.");
    const same =
      old &&
      v &&
      old.amount === v.amount &&
      old.status === v.status &&
      new Date(old.paid_at).toISOString() ===
        new Date(v.paidAt).toISOString() &&
      old.method === v.method &&
      old.reference === v.reference &&
      old.notes === v.notes;
    if (!input.auditRequest && (
      (input.kind === "create" && same) ||
      (input.kind === "update" && same) ||
      (input.kind === "delete" && !old)
    )) {
      await client.query("COMMIT");
      return;
    }
    if (input.kind === "create" && old)
      throw new Error(
        "This request was already saved with different values. Close and reopen the form.",
      );
    if (input.kind !== "create" && !old)
      throw new Error("This payment no longer exists. Refresh the page.");
    if (
      input.kind === "update" &&
      input.expected !== paymentVersion({ ...old, paidAt: old.paid_at })
    )
      throw new Error(
        "This payment changed since you opened it. Refresh before editing.",
      );
    if (v) {
      if (parent.status === "CANCELLED" || parent.status === "PLANNED")
        throw new Error(
          "Approve the agreement before recording or changing a payment.",
        );
      // Native Robux payment conversion belongs to the Discord payment flow; admin values are USD equivalents.
      const total = (
        await client.query(
          "SELECT coalesce(sum(amount),0)::text AS paid FROM payments WHERE commitment_id=$1 AND status='Recorded' AND id<>$2",
          [input.commitmentId, input.paymentId],
        )
      ).rows[0].paid;
      if (
        input.kind === "create" &&
        input.expectedRemaining !== undefined &&
        cents(input.expectedRemaining) !==
          Math.max(cents(parent.amount) - cents(total), 0)
      )
        throw new Error(
          "The unpaid balance changed. Refresh before recording another payment.",
        );
      if (
        v.status === "Recorded" &&
        cents(total) + cents(v.amount) > cents(parent.amount) &&
        !v.notes?.trim()
      )
        throw new Error(
          "Payment exceeds the agreement. Add a note explaining the bonus or overpayment.",
        );
      const pending = (
        await client.query(
          "SELECT id FROM payments WHERE commitment_id=$1 AND status='Pending' AND id<>$2",
          [input.commitmentId, input.paymentId],
        )
      ).rows[0];
      if (pending && (input.kind === "create" || v.status === "Pending"))
        throw new Error(
          "This agreement already has a pending payment. Edit that payment to confirm it instead.",
        );
    }
    let after = null;
    if (input.kind === "delete")
      await client.query("DELETE FROM payments WHERE id=$1", [input.paymentId]);
    else if (input.kind === "create")
      after = (
        await client.query(
          "INSERT INTO payments(id,commitment_id,amount,paid_at,method,reference,notes,status) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *",
          [
            input.paymentId,
            input.commitmentId,
            v!.amount,
            v!.paidAt,
            v!.method,
            v!.reference,
            v!.notes,
            v!.status,
          ],
        )
      ).rows[0];
    else
      after = (
        await client.query(
          "UPDATE payments SET amount=$2,paid_at=$3,method=$4,reference=$5,notes=$6,status=$7 WHERE id=$1 RETURNING *",
          [
            input.paymentId,
            v!.amount,
            v!.paidAt,
            v!.method,
            v!.reference,
            v!.notes,
            v!.status,
          ],
        )
      ).rows[0];
    await client.query(
      `UPDATE commitments SET status=CASE WHEN status='CANCELLED' THEN status WHEN (SELECT coalesce(sum(amount),0) FROM payments WHERE commitment_id=$1 AND status='Recorded')>=amount THEN 'PAID' WHEN status='PAID' THEN 'APPROVED' ELSE status END,updated_at=now() WHERE id=$1`,
      [input.commitmentId],
    );
    const event =
      "payment_" +
      { create: "recorded", update: "updated", delete: "deleted" }[input.kind];
    const summary =
      input.reason ?? (input.kind === "delete"
        ? "Removed incorrect payment; original record preserved in activity history."
        : `Payment ${input.kind === "create" ? "recorded" : "updated"} for ${parent.person_label}`);
    const metadata = JSON.stringify({
      commitmentId: input.commitmentId,
      paymentId: input.paymentId,
      ...(input.auditRequest ? { request: input.auditRequest } : {}),
    });
    await client.query(
      "INSERT INTO project_activity_log(project_id,event_type,summary,actor_label,before,after,metadata) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [
        input.projectId,
        event,
        summary,
        input.actorLabel,
        old ? JSON.stringify(old) : null,
        after ? JSON.stringify(after) : null,
        metadata,
      ],
    );
    await client.query(
      `INSERT INTO admin_activity_log(id,project_id,project_name,actor_label,actor_user_id,event_type,summary,target_type,target_id,before,after,metadata) VALUES($10,$1,(SELECT name FROM projects WHERE id=$1),$2,$3,$4,$5,'payment',$6,$7,$8,$9)`,
      [
        input.projectId,
        input.actorLabel,
        input.actorUserId,
        event,
        summary,
        input.paymentId,
        old ? JSON.stringify(old) : null,
        after ? JSON.stringify(after) : null,
        metadata,
        input.auditRequest ? requestKey : randomUUID(),
      ],
    );
    if (input.initiationId) {
      const initiation = await client.query(
        "UPDATE payment_initiations SET status='paid',coffee_paid_at=now(),coffee_paid_by_discord_user_id=$2,updated_at=now() WHERE id=$1 AND commitment_id=$3 RETURNING id",
        [input.initiationId, input.actorUserId, input.commitmentId],
      );
      if (initiation.rows.length !== 1)
        throw new Error("Payment initiation changed. Refresh and retry.");
    }
    if (requestKey && !input.auditRequest)
      await client.query(
        "INSERT INTO payment_requests(id,commitment_id,payload) VALUES($1,$2,$3)",
        [requestKey, input.commitmentId, payload],
      );
    await client.query("COMMIT");
    return { replayed: false, payment: after };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
export const newPaymentId = () => randomUUID();
