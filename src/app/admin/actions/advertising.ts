"use server";

import { revalidatePath } from "next/cache";

import { actorLabel, requireAuth } from "@/lib/admin/action-utils";
import { assertOwner } from "@/lib/admin/permissions";
import { revalidateAllAdminProjectData } from "@/lib/admin/cache";
import { savePaymentFundingDetails, setAdvertisingGameMapping } from "@/lib/budget/queries/advertising";

const optionalText = (form: FormData, key: string) => String(form.get(key) ?? "").trim() || null;

export async function saveAdvertisingMappingAction(form: FormData) {
  const context = await requireAuth();
  assertOwner(context);
  const projectId = optionalText(form, "projectId");
  await setAdvertisingGameMapping({
    sourceAccountId: String(form.get("sourceAccountId") ?? ""),
    universeId: String(form.get("universeId") ?? ""),
    label: String(form.get("label") ?? "").trim(),
    studioId: optionalText(form, "studioId"),
    projectId,
    actorLabel: actorLabel(context),
  });
  revalidatePath("/admin/advertising");
  revalidateAllAdminProjectData();
  revalidatePath("/admin/projects/[id]", "page");
  revalidatePath("/admin/projects");
  if (projectId) revalidatePath(`/admin/projects/${projectId}`);
}

export async function saveAdvertisingPaymentFundingAction(form: FormData) {
  const context = await requireAuth();
  assertOwner(context);
  const paidBy = String(form.get("paidBy") ?? "unknown");
  if (paidBy !== "business" && paidBy !== "coffee" && paidBy !== "loddy" && paidBy !== "other" && paidBy !== "unknown") {
    throw new Error("Choose who paid this payment.");
  }
  await savePaymentFundingDetails({
    paymentId: String(form.get("paymentId") ?? ""),
    paidBy,
    accountLabel: optionalText(form, "accountLabel"),
    evidence: optionalText(form, "evidence"),
    notes: optionalText(form, "notes"),
    expectedUpdatedAt: optionalText(form, "expectedUpdatedAt"),
    actorLabel: actorLabel(context),
  });
  revalidatePath("/admin/advertising");
}
