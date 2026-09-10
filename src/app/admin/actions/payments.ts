"use server";
import { getDb } from "@/db";
import { commitments, payments } from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  activityActor,
  requireAuth,
  revalidateProjectPaths,
} from "@/lib/admin/action-utils";
import { assertProjectAccess } from "@/lib/admin/permissions";
import {
  mutatePayment,
  type PaymentValues,
} from "@/lib/budget/payment-mutations";
import { parseAmount } from "@/lib/budget/money";

function values(form: FormData): PaymentValues {
  const status = String(form.get("status") ?? "Recorded");
  if (status !== "Recorded" && status !== "Pending")
    throw new Error("Choose Recorded or Pending.");
  const text = (key: string) => String(form.get(key) ?? "").trim() || null;
  const date = text("paidAt");
  if (!date || !Number.isFinite(new Date(date).getTime()))
    throw new Error("Enter a valid payment date.");
  return {
    amount: parseAmount(String(form.get("amount") ?? ""), true),
    paidAt: new Date(date).toISOString(),
    status,
    method: text("method"),
    reference: text("reference"),
    notes: text("notes"),
  };
}
export async function createPaymentAction(
  commitmentId: string,
  projectId: string,
  form: FormData,
) {
  const session = await requireAuth();
  const [c] = await getDb()
    .select()
    .from(commitments)
    .where(eq(commitments.id, commitmentId))
    .limit(1);
  if (!c || c.projectId !== projectId)
    throw new Error("Agreement does not belong to this project.");
  await assertProjectAccess(c.projectId);
  await mutatePayment({
    kind: "create",
    paymentId: String(form.get("submissionId") ?? ""),
    commitmentId,
    projectId,
    ...activityActor(session),
    values: values(form),
    expectedRemaining: Number(
      parseAmount(String(form.get("expectedRemaining") ?? "")),
    ),
  });
  revalidateProjectPaths(projectId);
}
export async function updatePaymentAction(paymentId: string, form: FormData) {
  const session = await requireAuth();
  const [row] = await getDb()
    .select()
    .from(payments)
    .where(eq(payments.id, paymentId))
    .limit(1);
  if (!row) throw new Error("Payment not found.");
  const [c] = await getDb()
    .select()
    .from(commitments)
    .where(eq(commitments.id, row.commitmentId))
    .limit(1);
  if (!c) throw new Error("Agreement not found.");
  await assertProjectAccess(c.projectId);
  await mutatePayment({
    kind: "update",
    paymentId,
    commitmentId: c.id,
    projectId: c.projectId,
    ...activityActor(session),
    values: values(form),
    expected: String(form.get("expected") ?? ""),
  });
  revalidateProjectPaths(c.projectId);
}
export async function deletePaymentAction(paymentId: string) {
  const session = await requireAuth();
  const [row] = await getDb()
    .select()
    .from(payments)
    .where(eq(payments.id, paymentId))
    .limit(1);
  if (!row) return;
  const [c] = await getDb()
    .select()
    .from(commitments)
    .where(eq(commitments.id, row.commitmentId))
    .limit(1);
  if (!c) throw new Error("Agreement not found.");
  await assertProjectAccess(c.projectId);
  await mutatePayment({
    kind: "delete",
    paymentId,
    commitmentId: c.id,
    projectId: c.projectId,
    ...activityActor(session),
  });
  revalidateProjectPaths(c.projectId);
}
