import { revalidatePath } from "next/cache";

import { revalidateAllAdminProjectData } from "@/lib/admin/cache";
import { auth } from "@/auth";
import { parseProjectPriority } from "@/lib/ops/project-status";

export async function requireAuth() {
  const session = await auth();
  if (!session?.user) {
    throw new Error("Unauthorized");
  }
  return session;
}

export function actorLabel(session: Awaited<ReturnType<typeof requireAuth>>): string {
  return session.user?.name ?? session.user?.email ?? session.user?.id ?? "Admin";
}

export function activityActor(session: Awaited<ReturnType<typeof requireAuth>>) {
  return {
    actorLabel: actorLabel(session),
    actorUserId: session.user?.id ?? null,
  };
}

export function parseMoney(raw: string): string {
  const n = Number.parseFloat(raw.replace(/,/g, ""));
  if (!Number.isFinite(n)) {
    throw new Error("Invalid amount");
  }
  return n.toFixed(2);
}

export function isOverheadProjectName(name: string): boolean {
  return name.trim().toLowerCase() === "overhead costs";
}

export function parseOptionalDate(raw: string): string | null {
  const v = raw.trim();
  return v.length > 0 ? v : null;
}

export function parseProjectOpsFromForm(formData: FormData) {
  return {
    startDate: parseOptionalDate(String(formData.get("startDate") ?? "")),
    targetDeadline: parseOptionalDate(String(formData.get("targetDeadline") ?? "")),
    actualReleaseDate: parseOptionalDate(String(formData.get("actualReleaseDate") ?? "")),
    projectLead: String(formData.get("projectLead") ?? "").trim() || null,
    priority: parseProjectPriority(String(formData.get("priority") ?? "normal")),
    notes: String(formData.get("notes") ?? "").trim() || null,
    internalNotes: String(formData.get("internalNotes") ?? "").trim() || null,
    lastUpdate: String(formData.get("lastUpdate") ?? "").trim() || null,
  };
}

export function revalidateProjectPaths(projectId?: string) {
  revalidateAllAdminProjectData(projectId);
  revalidatePath("/admin");
  revalidatePath("/admin/projects");
  revalidatePath("/admin/settings");
  revalidatePath("/admin/commitments");
  revalidatePath("/admin/payments");
  revalidatePath("/admin/resources");
  revalidatePath("/admin/activity");
  if (projectId) {
    revalidatePath(`/admin/projects/${projectId}`);
  }
}
