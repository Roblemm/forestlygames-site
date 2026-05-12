"use server";

import { revalidatePath } from "next/cache";

import { auth } from "@/auth";
import { getDb } from "@/db";
import {
  commitments,
  fundingSources,
  payments,
  projects,
  resourceLines,
  studios,
} from "@/db/schema";
import { nextCommitmentPublicCode, toNumber } from "@/lib/budget/queries";
import { parseCommitmentStatus } from "@/lib/budget/commitment-status";
import { syncCommitmentPaidStatusFromLedger } from "@/lib/budget/payment-ledger";
import { eq, sql } from "drizzle-orm";

async function requireAuth() {
  const session = await auth();
  if (!session?.user) {
    throw new Error("Unauthorized");
  }
  return session;
}

function parseMoney(raw: string): string {
  const n = Number.parseFloat(raw.replace(/,/g, ""));
  if (!Number.isFinite(n)) {
    throw new Error("Invalid amount");
  }
  return n.toFixed(2);
}

export async function updateGmgCapAction(formData: FormData) {
  await requireAuth();
  const cap = parseMoney(String(formData.get("cap") ?? "0"));
  const db = getDb();
  const [gmg] = await db.select().from(studios).where(eq(studios.slug, "gmg")).limit(1);
  if (!gmg) throw new Error("PartnerStudio studio missing");
  await db
    .update(studios)
    .set({ overallCapAmount: cap, updatedAt: new Date() })
    .where(eq(studios.id, gmg.id));
  revalidatePath("/admin");
}

export async function createProjectAction(formData: FormData) {
  await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error("Name required");
  const owningStudioId = String(formData.get("owningStudioId") ?? "");
  const fundingSourceIdRaw = String(formData.get("fundingSourceId") ?? "").trim();
  const status = String(formData.get("status") ?? "Active").trim() || "Active";
  const budgetRaw = String(formData.get("projectBudgetAmount") ?? "").trim();
  const countsAgainst = formData.get("countsAgainstStudioCap") === "on";
  const budgetRule = (String(formData.get("budgetRule") ?? "normal") === "paid_only"
    ? "paid_only"
    : "normal") as "normal" | "paid_only";
  const reserveRaw = String(formData.get("studioCapReserve") ?? "").trim();

  const db = getDb();
  await db.insert(projects).values({
    name,
    owningStudioId,
    fundingSourceId: fundingSourceIdRaw.length > 0 ? fundingSourceIdRaw : null,
    status,
    projectBudgetAmount: budgetRaw.length > 0 ? parseMoney(budgetRaw) : null,
    countsAgainstStudioCap: countsAgainst,
    budgetRule,
    studioCapReserve: reserveRaw.length > 0 ? parseMoney(reserveRaw) : null,
  });
  revalidatePath("/admin");
  revalidatePath("/admin/projects");
}

export async function updateProjectAction(projectId: string, formData: FormData) {
  await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error("Name required");
  const fundingSourceIdRaw = String(formData.get("fundingSourceId") ?? "").trim();
  const status = String(formData.get("status") ?? "Active").trim() || "Active";
  const budgetRaw = String(formData.get("projectBudgetAmount") ?? "").trim();
  const countsAgainst = formData.get("countsAgainstStudioCap") === "on";
  const budgetRule = (String(formData.get("budgetRule") ?? "normal") === "paid_only"
    ? "paid_only"
    : "normal") as "normal" | "paid_only";
  const reserveRaw = String(formData.get("studioCapReserve") ?? "").trim();
  const robuxRaw = String(formData.get("robuxBudgetAlloc") ?? "").trim();
  const usdSheetRaw = String(formData.get("usdBudgetSheet") ?? "").trim();
  const budgetsTotalRaw = String(formData.get("budgetsTotalUsdSheet") ?? "").trim();
  const sourceSheetRaw = String(formData.get("budgetSourceSheet") ?? "").trim();

  const db = getDb();
  await db
    .update(projects)
    .set({
      name,
      fundingSourceId: fundingSourceIdRaw.length > 0 ? fundingSourceIdRaw : null,
      status,
      projectBudgetAmount: budgetRaw.length > 0 ? parseMoney(budgetRaw) : null,
      countsAgainstStudioCap: countsAgainst,
      budgetRule,
      studioCapReserve: reserveRaw.length > 0 ? parseMoney(reserveRaw) : null,
      robuxBudgetAlloc: robuxRaw.length > 0 ? parseMoney(robuxRaw) : null,
      usdBudgetSheet: usdSheetRaw.length > 0 ? parseMoney(usdSheetRaw) : null,
      budgetsTotalUsdSheet: budgetsTotalRaw.length > 0 ? parseMoney(budgetsTotalRaw) : null,
      budgetSourceSheet: sourceSheetRaw.length > 0 ? sourceSheetRaw : null,
      updatedAt: new Date(),
    })
    .where(eq(projects.id, projectId));
  revalidatePath("/admin");
  revalidatePath("/admin/projects");
  revalidatePath(`/admin/projects/${projectId}`);
}

export async function createCommitmentAction(projectId: string, formData: FormData) {
  await requireAuth();
  const personLabel = String(formData.get("personLabel") ?? "").trim();
  if (!personLabel) throw new Error("Person / slot required");
  const amount = parseMoney(String(formData.get("amount") ?? "0"));
  const dueRaw = String(formData.get("dueDate") ?? "").trim();
  const status = parseCommitmentStatus(String(formData.get("status") ?? "APPROVED"));
  const needsReview = formData.get("agreementNeedsReview") === "on";
  const notes = String(formData.get("notes") ?? "").trim() || null;
  const publicCodeManual = String(formData.get("publicCode") ?? "").trim();
  const currency = String(formData.get("currency") ?? "USD").trim() || "USD";

  const db = getDb();
  const code =
    publicCodeManual.length > 0 ? publicCodeManual : await nextCommitmentPublicCode();

  if (status === "PAID") {
    throw new Error("New commitments cannot start as PAID. Choose APPROVED or PLANNED, then record a payment from the project or Payments page.");
  }

  await db.insert(commitments).values({
    projectId,
    personLabel,
    amount,
    currency,
    dueDate: dueRaw.length > 0 ? dueRaw : null,
    status,
    publicCode: code,
    agreementNeedsReview: needsReview,
    notes,
  });
  revalidatePath("/admin");
  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath("/admin/commitments");
}

export async function updateCommitmentAction(commitmentId: string, projectId: string, formData: FormData) {
  await requireAuth();
  const targetProjectId = String(formData.get("projectId") ?? projectId).trim();
  if (!targetProjectId) throw new Error("Project required");
  const personLabel = String(formData.get("personLabel") ?? "").trim();
  if (!personLabel) throw new Error("Person / slot required");
  const amount = parseMoney(String(formData.get("amount") ?? "0"));
  const currency = String(formData.get("currency") ?? "USD").trim() || "USD";
  const dueRaw = String(formData.get("dueDate") ?? "").trim();
  const status = parseCommitmentStatus(String(formData.get("status") ?? "APPROVED"));
  const needsReview = formData.get("agreementNeedsReview") === "on";
  const notes = String(formData.get("notes") ?? "").trim() || null;

  const db = getDb();
  if (status === "PAID") {
    const [{ total }] = await db
      .select({
        total: sql<string>`coalesce(sum(${payments.amount})::numeric, 0)`,
      })
      .from(payments)
      .where(eq(payments.commitmentId, commitmentId));
    const paid = toNumber(total);
    if (paid + 0.005 < toNumber(amount)) {
      throw new Error(
        "Payments must cover the full line before marking PAID. Record payouts with Pay, or lower the commitment amount if the obligation was reduced.",
      );
    }
  }

  await db
    .update(commitments)
    .set({
      projectId: targetProjectId,
      personLabel,
      amount,
      currency,
      dueDate: dueRaw.length > 0 ? dueRaw : null,
      status,
      agreementNeedsReview: needsReview,
      notes,
      updatedAt: new Date(),
    })
    .where(eq(commitments.id, commitmentId));
  await syncCommitmentPaidStatusFromLedger(db, commitmentId);
  revalidatePath("/admin");
  revalidatePath("/admin/commitments");
  revalidatePath("/admin/payments");
  revalidatePath(`/admin/projects/${projectId}`);
  if (targetProjectId !== projectId) {
    revalidatePath(`/admin/projects/${targetProjectId}`);
  }
}

export async function createPaymentAction(commitmentId: string, projectId: string, formData: FormData) {
  await requireAuth();
  const amount = parseMoney(String(formData.get("amount") ?? "0"));
  const paidAtRaw = String(formData.get("paidAt") ?? "").trim();
  const method = String(formData.get("method") ?? "").trim() || null;
  const reference = String(formData.get("reference") ?? "").trim() || null;
  const notes = String(formData.get("notes") ?? "").trim() || null;

  const db = getDb();
  const [commitmentRow] = await db.select().from(commitments).where(eq(commitments.id, commitmentId)).limit(1);
  if (!commitmentRow) throw new Error("Commitment not found");
  if (commitmentRow.status === "CANCELLED") {
    throw new Error("Cannot record payments on a cancelled commitment.");
  }

  await db.insert(payments).values({
    commitmentId,
    amount,
    paidAt: paidAtRaw.length > 0 ? new Date(paidAtRaw) : new Date(),
    method,
    reference,
    notes,
  });
  await syncCommitmentPaidStatusFromLedger(db, commitmentId);
  revalidatePath("/admin");
  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath("/admin/commitments");
  revalidatePath("/admin/payments");
}

export async function updatePaymentAction(paymentId: string, formData: FormData) {
  await requireAuth();
  const amount = parseMoney(String(formData.get("amount") ?? "0"));
  const paidAtRaw = String(formData.get("paidAt") ?? "").trim();
  const method = String(formData.get("method") ?? "").trim() || null;
  const reference = String(formData.get("reference") ?? "").trim() || null;
  const notes = String(formData.get("notes") ?? "").trim() || null;

  const db = getDb();
  const [row] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
  if (!row) throw new Error("Payment not found");

  await db
    .update(payments)
    .set({
      amount,
      paidAt: paidAtRaw.length > 0 ? new Date(paidAtRaw) : row.paidAt,
      method,
      reference,
      notes,
    })
    .where(eq(payments.id, paymentId));

  const [c] = await db.select().from(commitments).where(eq(commitments.id, row.commitmentId)).limit(1);
  await syncCommitmentPaidStatusFromLedger(db, row.commitmentId);
  const projectId = c?.projectId;
  revalidatePath("/admin/payments");
  revalidatePath("/admin");
  revalidatePath("/admin/commitments");
  if (projectId) {
    revalidatePath(`/admin/projects/${projectId}`);
  }
}

export async function deletePaymentAction(paymentId: string) {
  await requireAuth();
  const db = getDb();
  const [row] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
  if (!row) throw new Error("Payment not found");
  const commitmentId = row.commitmentId;
  await db.delete(payments).where(eq(payments.id, paymentId));
  const [c] = await db.select().from(commitments).where(eq(commitments.id, commitmentId)).limit(1);
  await syncCommitmentPaidStatusFromLedger(db, commitmentId);
  revalidatePath("/admin/payments");
  revalidatePath("/admin");
  revalidatePath("/admin/commitments");
  if (c?.projectId) {
    revalidatePath(`/admin/projects/${c.projectId}`);
  }
}

export async function createFundingSourceAction(formData: FormData) {
  await requireAuth();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error("Name required");
  const notes = String(formData.get("notes") ?? "").trim() || null;
  const db = getDb();
  await db.insert(fundingSources).values({ name, notes });
  revalidatePath("/admin");
}

export async function createResourceLineAction(formData: FormData) {
  await requireAuth();
  const ownerLabel = String(formData.get("ownerLabel") ?? "").trim() || null;
  const resourceType = String(formData.get("resourceType") ?? "").trim();
  if (!resourceType) throw new Error("Type required");
  const nativeRaw = String(formData.get("amountNative") ?? "").trim();
  const usd = parseMoney(String(formData.get("usdEquivalent") ?? "0"));
  const sortOrder = Number.parseInt(String(formData.get("sortOrder") ?? "0"), 10) || 0;

  const db = getDb();
  await db.insert(resourceLines).values({
    ownerLabel,
    resourceType,
    amountNative: nativeRaw.length > 0 ? parseMoney(nativeRaw) : null,
    usdEquivalent: usd,
    sortOrder,
  });
  revalidatePath("/admin");
}

export async function deleteResourceLineAction(id: string) {
  await requireAuth();
  const db = getDb();
  await db.delete(resourceLines).where(eq(resourceLines.id, id));
  revalidatePath("/admin");
}

export async function updateCommitmentStatusAction(
  commitmentId: string,
  projectId: string,
  formData: FormData,
) {
  await requireAuth();
  const status = parseCommitmentStatus(String(formData.get("status") ?? "APPROVED"));
  if (status === "PAID") {
    throw new Error("Use Pay to record a payment. The line becomes PAID when payments cover the amount.");
  }
  const db = getDb();
  await db
    .update(commitments)
    .set({ status, updatedAt: new Date() })
    .where(eq(commitments.id, commitmentId));
  await syncCommitmentPaidStatusFromLedger(db, commitmentId);
  revalidatePath(`/admin/projects/${projectId}`);
  revalidatePath("/admin");
  revalidatePath("/admin/commitments");
  revalidatePath("/admin/payments");
}
