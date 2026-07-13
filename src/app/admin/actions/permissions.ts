"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";

import {
  ADMIN_IMPERSONATION_COOKIE,
  assertActualOwner,
  assertOwner,
  getDisplayLabelForDiscordUser,
  getAdminPermissionContext,
  replaceProjectManagerAssignments,
  setProgramManagerProjectIds,
  upsertAdminUser,
} from "@/lib/admin/permissions";

function selectedValues(formData: FormData, key: string) {
  return formData
    .getAll(key)
    .map((value) => String(value).trim())
    .filter(Boolean);
}

export async function saveProgramManagerAccessAction(formData: FormData) {
  const context = await getAdminPermissionContext();
  assertOwner(context);
  await setProgramManagerProjectIds(selectedValues(formData, "projectIds"));
  revalidatePath("/admin/permissions");
}

export async function saveAdminUserAction(formData: FormData) {
  const context = await getAdminPermissionContext();
  assertOwner(context);

  const discordUserId = String(formData.get("discordUserId") ?? "").trim();
  const role = String(formData.get("role") ?? "").trim() as "owner" | "program_manager" | "project_manager";
  const displayName = String(formData.get("displayName") ?? "").trim() || null;
  const isActive = String(formData.get("isActive") ?? "on") === "on";
  if (!discordUserId) throw new Error("Discord user ID is required.");

  await upsertAdminUser({ discordUserId, role, displayName, isActive });
  const managerLabel = displayName || (await getDisplayLabelForDiscordUser(discordUserId));

  if (role === "project_manager") {
    const projectIds = selectedValues(formData, "projectIds");
    await replaceProjectManagerAssignments(discordUserId, projectIds, managerLabel);
  } else {
    await replaceProjectManagerAssignments(discordUserId, [], managerLabel);
  }

  revalidatePath("/admin/permissions");
}

export async function startViewAsAction(formData: FormData) {
  const context = await getAdminPermissionContext();
  assertOwner(context);
  const discordUserId = String(formData.get("discordUserId") ?? "").trim();
  if (!discordUserId) throw new Error("Discord user ID is required.");
  const cookieStore = await cookies();
  cookieStore.set(ADMIN_IMPERSONATION_COOKIE, discordUserId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
  revalidatePath("/admin");
  revalidatePath("/admin/projects");
  revalidatePath("/admin/permissions");
}

export async function stopViewAsAction() {
  const context = await getAdminPermissionContext();
  assertActualOwner(context);
  const cookieStore = await cookies();
  cookieStore.delete(ADMIN_IMPERSONATION_COOKIE);
  revalidatePath("/admin");
  revalidatePath("/admin/projects");
  revalidatePath("/admin/permissions");
}
