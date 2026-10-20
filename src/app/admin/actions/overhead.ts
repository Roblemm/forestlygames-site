"use server";
import { revalidatePath } from "next/cache";
import { actorLabel, requireAuth } from "@/lib/admin/action-utils";
import { assertOwner } from "@/lib/admin/permissions";
import { saveOverheadSchedule } from "@/lib/budget/queries/overhead";
import type { OverheadCadence, OverheadUnit } from "@/lib/budget/overhead";

export async function saveOverheadScheduleAction(form: FormData) {
  const context = await requireAuth();
  assertOwner(context);
  const text = (key: string) => String(form.get(key) ?? "").trim();
  await saveOverheadSchedule({ id: text("id"), projectId: text("projectId"), commitmentId: text("commitmentId") || null,
    name: text("name"), amount: text("amount"), currency: text("currency") as OverheadUnit, cadence: text("cadence") as OverheadCadence,
    startsOn: text("startsOn"), endsOn: text("endsOn") || null, active: form.get("active") === "on", sourceEvidence: text("sourceEvidence"), notes: text("notes") || null,
    expectedUpdatedAt: text("expectedUpdatedAt") || null, actorLabel: actorLabel(context) });
  revalidatePath("/admin/overhead");
}
