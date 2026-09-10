"use server";
import { assertOwner } from "@/lib/admin/permissions";


import { revalidatePath } from "next/cache";

import { activityActor, parseMoney, requireAuth } from "@/lib/admin/action-utils";
import { adminCacheTags, revalidateAdminCache } from "@/lib/admin/cache";
import { getDb } from "@/db";
import { budgetSettings, fundingSources, resourceLines, studios } from "@/db/schema";
import { toNumber } from "@/lib/budget/numbers";
import { PartnerStudio_CAP_PAID_SOURCE_ACCOUNT_KEY } from "@/lib/budget/coffee-gmg-fund";
import { recordAdminActivity } from "@/lib/ops/admin-activity";
import { formatUsd } from "@/lib/format-money";
import { eq } from "drizzle-orm";

export async function updateGmgCapAction(formData: FormData) {
  const session = await requireAuth();
  assertOwner(session);
  const actor = activityActor(session);
  const cap = parseMoney(String(formData.get("cap") ?? "0"));
  const db = getDb();
  const [gmg] = await db.select().from(studios).where(eq(studios.slug, "gmg")).limit(1);
  if (!gmg) throw new Error("PartnerStudio studio missing");
  const beforeCap = gmg.overallCapAmount;
  await db
    .update(studios)
    .set({ overallCapAmount: cap, updatedAt: new Date() })
    .where(eq(studios.id, gmg.id));
  await recordAdminActivity({
    actorLabel: actor.actorLabel,
    actorUserId: actor.actorUserId,
    eventType: "gmg_cap_updated",
    summary: `Changed PartnerStudio cap from ${formatUsd(toNumber(beforeCap))} to ${formatUsd(toNumber(cap))}`,
    targetType: "studio",
    targetId: gmg.id,
    before: { cap: beforeCap },
    after: { cap },
  });
  revalidateAdminCache(adminCacheTags.overview, adminCacheTags.settings, adminCacheTags.activity);
  revalidatePath("/admin");
  revalidatePath("/admin/settings");
  revalidatePath("/admin/activity");
}

export async function updateCoffeePaidSourceAction(formData: FormData) {
  const session = await requireAuth();
  assertOwner(session);
  const actor = activityActor(session);
  const accountName = String(formData.get("accountName") ?? "").trim();
  const db = getDb();
  const [existing] = await db
    .select()
    .from(budgetSettings)
    .where(eq(budgetSettings.key, PartnerStudio_CAP_PAID_SOURCE_ACCOUNT_KEY))
    .limit(1);
  const beforeAccount = existing?.value ?? "";
  await db
    .insert(budgetSettings)
    .values({
      key: PartnerStudio_CAP_PAID_SOURCE_ACCOUNT_KEY,
      value: accountName,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: budgetSettings.key,
      set: { value: accountName, updatedAt: new Date() },
    });
  await recordAdminActivity({
    actorLabel: actor.actorLabel,
    actorUserId: actor.actorUserId,
    eventType: "coffee_paid_source_updated",
    summary: beforeAccount
      ? `Changed Coffee paid source from "${beforeAccount}" to "${accountName}"`
      : `Set Coffee paid source to "${accountName}"`,
    targetType: "budget_setting",
    targetId: PartnerStudio_CAP_PAID_SOURCE_ACCOUNT_KEY,
    before: { accountName: beforeAccount },
    after: { accountName },
  });
  revalidateAdminCache(adminCacheTags.overview, adminCacheTags.settings, adminCacheTags.activity);
  revalidatePath("/admin");
  revalidatePath("/admin/settings");
  revalidatePath("/admin/activity");
}

export async function createFundingSourceAction(formData: FormData) {
  const session = await requireAuth();
  assertOwner(session);
  const actor = activityActor(session);
  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error("Name required");
  const notes = String(formData.get("notes") ?? "").trim() || null;
  const db = getDb();
  const [created] = await db.insert(fundingSources).values({ name, notes }).returning();
  if (created) {
    await recordAdminActivity({
      actorLabel: actor.actorLabel,
      actorUserId: actor.actorUserId,
      eventType: "funding_source_created",
      summary: `Added funding source "${name}"`,
      targetType: "funding_source",
      targetId: created.id,
      after: { name, notes },
    });
  }
  revalidateAdminCache(adminCacheTags.reference, adminCacheTags.settings, adminCacheTags.activity);
  revalidatePath("/admin");
  revalidatePath("/admin/settings");
  revalidatePath("/admin/activity");
}

export async function createResourceLineAction(formData: FormData) {
  const session = await requireAuth();
  assertOwner(session);
  const actor = activityActor(session);
  const ownerLabel = String(formData.get("ownerLabel") ?? "").trim() || null;
  const resourceType = String(formData.get("resourceType") ?? "").trim();
  if (!resourceType) throw new Error("Type required");
  const nativeRaw = String(formData.get("amountNative") ?? "").trim();
  const usd = parseMoney(String(formData.get("usdEquivalent") ?? "0"));
  const sortOrder = Number.parseInt(String(formData.get("sortOrder") ?? "0"), 10) || 0;

  const db = getDb();
  const [created] = await db.insert(resourceLines).values({
    ownerLabel,
    resourceType,
    amountNative: nativeRaw.length > 0 ? parseMoney(nativeRaw) : null,
    usdEquivalent: usd,
    sortOrder,
  }).returning();
  if (created) {
    const ownerPart = ownerLabel ? ` (${ownerLabel})` : "";
    await recordAdminActivity({
      actorLabel: actor.actorLabel,
      actorUserId: actor.actorUserId,
      eventType: "resource_line_created",
      summary: `Added ${resourceType} resource${ownerPart} — ${formatUsd(toNumber(usd))}`,
      targetType: "resource_line",
      targetId: created.id,
      after: { ownerLabel, resourceType, usdEquivalent: usd },
    });
  }
  revalidateAdminCache(adminCacheTags.resources, adminCacheTags.reference, adminCacheTags.activity);
  revalidatePath("/admin");
  revalidatePath("/admin/resources");
  revalidatePath("/admin/activity");
}

export async function deleteResourceLineAction(id: string) {
  const session = await requireAuth();
  assertOwner(session);
  const actor = activityActor(session);
  const db = getDb();
  const [row] = await db.select().from(resourceLines).where(eq(resourceLines.id, id)).limit(1);
  if (!row) throw new Error("Resource line not found");
  await db.delete(resourceLines).where(eq(resourceLines.id, id));
  const ownerPart = row.ownerLabel ? ` (${row.ownerLabel})` : "";
  await recordAdminActivity({
    actorLabel: actor.actorLabel,
    actorUserId: actor.actorUserId,
    eventType: "resource_line_deleted",
    summary: `Removed ${row.resourceType} resource${ownerPart}`,
    targetType: "resource_line",
    targetId: id,
    before: {
      ownerLabel: row.ownerLabel,
      resourceType: row.resourceType,
      usdEquivalent: row.usdEquivalent,
    },
  });
  revalidateAdminCache(adminCacheTags.resources, adminCacheTags.reference, adminCacheTags.activity);
  revalidatePath("/admin");
  revalidatePath("/admin/resources");
  revalidatePath("/admin/activity");
}
