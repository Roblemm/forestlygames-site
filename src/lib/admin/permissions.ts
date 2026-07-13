import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { auth, getDiscordAdminAllowlist } from "@/auth";
import { getDb } from "@/db";
import {
  adminRoleProjectAccess,
  adminUserProjectAccess,
  adminUsers,
  discordUsers,
  projects,
} from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";

export const ADMIN_IMPERSONATION_COOKIE = "fg_admin_view_as";

export type AdminRole = "owner" | "program_manager" | "project_manager";

export type AdminPermissionContext = {
  actualUserId: string;
  actualDisplayName: string;
  userId: string;
  displayName: string;
  role: AdminRole;
  isOwner: boolean;
  isImpersonating: boolean;
  impersonatedUserId: string | null;
  accessibleProjectIds: string[] | null;
};

function displayNameFromRow(row: {
  adminDisplayName?: string | null;
  discordDisplayName?: string | null;
  globalName?: string | null;
  username?: string | null;
}): string {
  return (
    row.adminDisplayName?.trim() ||
    row.discordDisplayName?.trim() ||
    row.globalName?.trim() ||
    row.username?.trim() ||
    "Admin"
  );
}

async function loadStoredAdmin(discordUserId: string) {
  const db = getDb();
  const [row] = await db
    .select({
      discordUserId: adminUsers.discordUserId,
      role: adminUsers.role,
      isActive: adminUsers.isActive,
      adminDisplayName: adminUsers.displayName,
      discordDisplayName: discordUsers.displayName,
      globalName: discordUsers.globalName,
      username: discordUsers.username,
    })
    .from(adminUsers)
    .leftJoin(discordUsers, eq(adminUsers.discordUserId, discordUsers.id))
    .where(eq(adminUsers.discordUserId, discordUserId))
    .limit(1);
  return row ?? null;
}

async function accessibleProjectIdsForRole(role: AdminRole, discordUserId: string): Promise<string[] | null> {
  if (role === "owner") return null;

  const db = getDb();
  if (role === "program_manager") {
    const rows = await db
      .select({ projectId: adminRoleProjectAccess.projectId })
      .from(adminRoleProjectAccess)
      .where(eq(adminRoleProjectAccess.role, "program_manager"));
    return rows.map((row) => row.projectId);
  }

  const rows = await db
    .select({ projectId: adminUserProjectAccess.projectId })
    .from(adminUserProjectAccess)
    .where(eq(adminUserProjectAccess.discordUserId, discordUserId));
  return rows.map((row) => row.projectId);
}

async function resolveAdminUser(discordUserId: string): Promise<AdminPermissionContext | null> {
  const stored = await loadStoredAdmin(discordUserId);
  const ownerAllowlist = getDiscordAdminAllowlist();
  const isOwner = ownerAllowlist.has(discordUserId) || stored?.role === "owner";

  if (stored && !stored.isActive && !isOwner) {
    return null;
  }
  if (!stored && !isOwner) {
    return null;
  }

  const role: AdminRole = isOwner ? "owner" : stored?.role ?? "project_manager";
  return {
    actualUserId: discordUserId,
    actualDisplayName: stored ? displayNameFromRow(stored) : "Owner",
    userId: discordUserId,
    displayName: stored ? displayNameFromRow(stored) : "Owner",
    role,
    isOwner,
    isImpersonating: false,
    impersonatedUserId: null,
    accessibleProjectIds: await accessibleProjectIdsForRole(role, discordUserId),
  };
}

export async function getAdminPermissionContext(): Promise<AdminPermissionContext> {
  const session = await auth();
  const actualUserId = session?.user?.id;
  if (!session?.user || !actualUserId) {
    throw new Error("Unauthorized");
  }

  const actualContext = await resolveAdminUser(actualUserId);
  if (!actualContext) {
    throw new Error("Unauthorized");
  }

  if (!actualContext.isOwner) {
    return actualContext;
  }

  const cookieStore = await cookies();
  const impersonatedUserId = cookieStore.get(ADMIN_IMPERSONATION_COOKIE)?.value?.trim();
  if (!impersonatedUserId || impersonatedUserId === actualUserId) {
    return actualContext;
  }

  const impersonated = await resolveAdminUser(impersonatedUserId);
  if (!impersonated) {
    return actualContext;
  }

  return {
    ...impersonated,
    actualUserId,
    actualDisplayName: actualContext.displayName,
    isOwner: true,
    isImpersonating: true,
    impersonatedUserId,
  };
}

export async function getAdminPermissionContextOrNull(): Promise<AdminPermissionContext | null> {
  try {
    return await getAdminPermissionContext();
  } catch {
    return null;
  }
}

export async function requireAdminPermissionContext() {
  try {
    return await getAdminPermissionContext();
  } catch {
    redirect("/admin/sign-in");
  }
}

export function canAccessProject(context: AdminPermissionContext, projectId: string): boolean {
  return context.accessibleProjectIds == null || context.accessibleProjectIds.includes(projectId);
}

export function canAccessOwnerArea(context: AdminPermissionContext): boolean {
  return context.role === "owner" && !context.isImpersonating;
}

export function assertOwner(context: AdminPermissionContext) {
  if (!canAccessOwnerArea(context)) {
    throw new Error("Owner access required");
  }
}

export function assertActualOwner(context: AdminPermissionContext) {
  if (!context.isOwner) {
    throw new Error("Owner access required");
  }
}

export async function assertProjectAccess(projectId: string) {
  const context = await getAdminPermissionContext();
  if (!canAccessProject(context, projectId)) {
    throw new Error("You do not have access to this project.");
  }
  return context;
}

export async function getScopedProjectIdsOrAll() {
  const context = await getAdminPermissionContext();
  return context.accessibleProjectIds;
}

export async function getVisibleProjects() {
  const scopedIds = await getScopedProjectIdsOrAll();
  const db = getDb();
  const baseQuery = db
    .select({ id: projects.id, name: projects.name })
    .from(projects);
  if (scopedIds == null) {
    return baseQuery.orderBy(projects.name);
  }
  if (scopedIds.length === 0) {
    return [];
  }
  return baseQuery.where(inArray(projects.id, scopedIds)).orderBy(projects.name);
}

export async function getProgramManagerProjectIds() {
  const db = getDb();
  const rows = await db
    .select({ projectId: adminRoleProjectAccess.projectId })
    .from(adminRoleProjectAccess)
    .where(eq(adminRoleProjectAccess.role, "program_manager"));
  return rows.map((row) => row.projectId);
}

export async function setProgramManagerProjectIds(nextProjectIds: string[]) {
  const db = getDb();
  await db.delete(adminRoleProjectAccess).where(eq(adminRoleProjectAccess.role, "program_manager"));
  if (nextProjectIds.length > 0) {
    await db.insert(adminRoleProjectAccess).values(
      nextProjectIds.map((projectId) => ({
        role: "program_manager" as const,
        projectId,
      })),
    );
  }
}

export async function getProjectManagerAssignments() {
  const db = getDb();
  return db
    .select({
      discordUserId: adminUsers.discordUserId,
      role: adminUsers.role,
      isActive: adminUsers.isActive,
      adminDisplayName: adminUsers.displayName,
      discordDisplayName: discordUsers.displayName,
      globalName: discordUsers.globalName,
      username: discordUsers.username,
      projectId: adminUserProjectAccess.projectId,
    })
    .from(adminUsers)
    .leftJoin(discordUsers, eq(adminUsers.discordUserId, discordUsers.id))
    .leftJoin(adminUserProjectAccess, eq(adminUsers.discordUserId, adminUserProjectAccess.discordUserId))
    .where(inArray(adminUsers.role, ["program_manager", "project_manager"]));
}

export async function upsertAdminUser(input: {
  discordUserId: string;
  role: AdminRole;
  displayName: string | null;
  isActive: boolean;
}) {
  const db = getDb();
  await db
    .insert(adminUsers)
    .values({
      discordUserId: input.discordUserId,
      role: input.role,
      displayName: input.displayName,
      isActive: input.isActive,
    })
    .onConflictDoUpdate({
      target: adminUsers.discordUserId,
      set: {
        role: input.role,
        displayName: input.displayName,
        isActive: input.isActive,
        updatedAt: new Date(),
      },
    });
}

export async function replaceProjectManagerAssignments(
  discordUserId: string,
  nextProjectIds: string[],
  managerLabel: string,
) {
  const db = getDb();
  const existingAssignments = await db
    .select({ projectId: adminUserProjectAccess.projectId })
    .from(adminUserProjectAccess)
    .where(eq(adminUserProjectAccess.discordUserId, discordUserId));

  await db.delete(adminUserProjectAccess).where(eq(adminUserProjectAccess.discordUserId, discordUserId));
  const removedProjectIds = existingAssignments
    .map((row) => row.projectId)
    .filter((projectId) => !nextProjectIds.includes(projectId));

  if (removedProjectIds.length > 0) {
    await db
      .update(projects)
      .set({ projectLead: null, updatedAt: new Date() })
      .where(and(inArray(projects.id, removedProjectIds), eq(projects.projectLead, managerLabel)));
  }

  if (nextProjectIds.length > 0) {
    await db.insert(adminUserProjectAccess).values(
      nextProjectIds.map((projectId) => ({
        discordUserId,
        projectId,
        isProjectLead: true,
      })),
    );

    await db
      .update(projects)
      .set({ projectLead: managerLabel, updatedAt: new Date() })
      .where(inArray(projects.id, nextProjectIds));
  }
}

export async function getProjectManagerProjectIds(discordUserId: string) {
  const db = getDb();
  const rows = await db
    .select({
      projectId: adminUserProjectAccess.projectId,
      isProjectLead: adminUserProjectAccess.isProjectLead,
    })
    .from(adminUserProjectAccess)
    .where(eq(adminUserProjectAccess.discordUserId, discordUserId));
  return rows;
}

export async function getAdminDirectory() {
  const db = getDb();
  return db
    .select({
      discordUserId: adminUsers.discordUserId,
      role: adminUsers.role,
      isActive: adminUsers.isActive,
      adminDisplayName: adminUsers.displayName,
      discordDisplayName: discordUsers.displayName,
      globalName: discordUsers.globalName,
      username: discordUsers.username,
    })
    .from(adminUsers)
    .leftJoin(discordUsers, eq(adminUsers.discordUserId, discordUsers.id));
}

export async function getKnownDiscordUsersForAdmin() {
  const db = getDb();
  return db
    .select({
      id: discordUsers.id,
      displayName: discordUsers.displayName,
      globalName: discordUsers.globalName,
      username: discordUsers.username,
    })
    .from(discordUsers)
    .where(and(eq(discordUsers.isBot, false), eq(discordUsers.isActive, true)));
}

export async function getDisplayLabelForDiscordUser(discordUserId: string) {
  const db = getDb();
  const [row] = await db
    .select({
      adminDisplayName: adminUsers.displayName,
      discordDisplayName: discordUsers.displayName,
      globalName: discordUsers.globalName,
      username: discordUsers.username,
    })
    .from(discordUsers)
    .leftJoin(adminUsers, eq(adminUsers.discordUserId, discordUsers.id))
    .where(eq(discordUsers.id, discordUserId))
    .limit(1);

  if (!row) return discordUserId;
  return displayNameFromRow(row);
}
