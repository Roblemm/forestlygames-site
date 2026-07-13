import { redirect } from "next/navigation";

import {
  saveAdminUserAction,
  saveProgramManagerAccessAction,
  startViewAsAction,
  stopViewAsAction,
} from "@/app/admin/actions/permissions";
import {
  canAccessOwnerArea,
  getAdminDirectory,
  getKnownDiscordUsersForAdmin,
  getProgramManagerProjectIds,
  getProjectManagerAssignments,
  requireAdminPermissionContext,
  getVisibleProjects,
} from "@/lib/admin/permissions";

export const metadata = {
  title: "Permissions",
};

export const dynamic = "force-dynamic";

export default async function AdminPermissionsPage() {
  const context = await requireAdminPermissionContext();
  if (!canAccessOwnerArea(context)) {
    redirect("/admin/projects");
  }

  const [projects, programManagerProjectIds, directory, knownUsers, projectManagerAssignments] =
    await Promise.all([
      getVisibleProjects(),
      getProgramManagerProjectIds(),
      getAdminDirectory(),
      getKnownDiscordUsersForAdmin(),
      getProjectManagerAssignments(),
    ]);

  const projectManagerMap = new Map<
    string,
    {
      role: "project_manager" | "program_manager";
      isActive: boolean;
      displayName: string;
      projectIds: string[];
      leadProjectId: string | null;
    }
  >();

  for (const row of projectManagerAssignments) {
    const displayName =
      row.adminDisplayName?.trim() ||
      row.discordDisplayName?.trim() ||
      row.globalName?.trim() ||
      row.username?.trim() ||
      row.discordUserId;
    const existing = projectManagerMap.get(row.discordUserId) ?? {
      role: row.role === "program_manager" ? "program_manager" : "project_manager",
      isActive: row.isActive,
      displayName,
      projectIds: [] as string[],
      leadProjectId: null,
    };
    if (row.projectId) existing.projectIds.push(row.projectId);
    if (row.isProjectLead && row.projectId) existing.leadProjectId = row.projectId;
    projectManagerMap.set(row.discordUserId, existing);
  }

  const projectManagers = [...projectManagerMap.entries()].filter(([, value]) => value.role === "project_manager");
  const roleMembers = directory.filter((entry) => entry.role === "program_manager");

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/45 p-6">
        <h1 className="text-2xl font-semibold text-white">Permissions</h1>
        <p className="mt-2 max-w-3xl text-sm text-zinc-400">
          Add admins by Discord ID, choose whether they are program managers or project managers, and preview the
          dashboard from their view.
        </p>
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/35 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-white">View as user</h2>
            <p className="mt-1 text-sm text-zinc-500">
              Preview exactly what a manager can see before handing access over.
            </p>
          </div>
          {context.isImpersonating ? (
            <form action={stopViewAsAction}>
              <button className="rounded-lg border border-amber-500/40 bg-amber-950/35 px-4 py-2 text-sm font-medium text-amber-100">
                Exit view-as mode
              </button>
            </form>
          ) : null}
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          {directory.map((entry) => {
            const label =
              entry.adminDisplayName?.trim() ||
              entry.discordDisplayName?.trim() ||
              entry.globalName?.trim() ||
              entry.username?.trim() ||
              entry.discordUserId;
            return (
              <form key={entry.discordUserId} action={startViewAsAction}>
                <input type="hidden" name="discordUserId" value={entry.discordUserId} />
                <button className="rounded-lg border border-zinc-700 bg-zinc-900/70 px-3 py-2 text-sm text-zinc-200 hover:border-zinc-500">
                  View as {label}
                </button>
              </form>
            );
          })}
        </div>
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/35 p-6">
        <h2 className="text-lg font-semibold text-white">Program managers</h2>
        <p className="mt-1 text-sm text-zinc-500">
          Program managers all share the same project access. Add people to the role, then manage the shared project
          list here.
        </p>
        <div className="mt-4 flex flex-wrap gap-2 text-sm text-zinc-300">
          {roleMembers.length > 0 ? roleMembers.map((entry) => (
            <span key={entry.discordUserId} className="rounded-full border border-zinc-700 px-3 py-1">
              {entry.adminDisplayName?.trim() || entry.discordDisplayName?.trim() || entry.globalName?.trim() || entry.username?.trim() || entry.discordUserId}
            </span>
          )) : <span className="text-zinc-500">No program managers added yet.</span>}
        </div>
        <form action={saveProgramManagerAccessAction} className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => (
            <label key={project.id} className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/40 px-3 py-2 text-sm text-zinc-200">
              <input type="checkbox" name="projectIds" value={project.id} defaultChecked={programManagerProjectIds.includes(project.id)} />
              <span>{project.name}</span>
            </label>
          ))}
          <div className="sm:col-span-2 lg:col-span-3 pt-2">
            <button className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500">
              Save shared program-manager access
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/35 p-6">
        <h2 className="text-lg font-semibold text-white">Add or update admin user</h2>
        <form action={saveAdminUserAction} className="mt-5 grid gap-4">
          <label className="flex flex-col gap-1 text-sm text-zinc-300">
            Discord user ID
            <input
              name="discordUserId"
              list="known-discord-users"
              placeholder="Paste Discord ID"
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100"
            />
            <datalist id="known-discord-users">
              {knownUsers.map((user) => (
                <option key={user.id} value={user.id}>
                  {(user.displayName?.trim() || user.globalName?.trim() || user.username?.trim() || user.id) + ` (${user.id})`}
                </option>
              ))}
            </datalist>
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-300">
            Custom display name
            <input name="displayName" className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-300">
            Role
            <select name="role" defaultValue="project_manager" className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100">
              <option value="program_manager">Program manager</option>
              <option value="project_manager">Project manager</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm text-zinc-300">
            <input type="checkbox" name="isActive" defaultChecked />
            Active
          </label>
          <div>
            <p className="mb-2 text-sm font-medium text-zinc-300">Project-manager projects</p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {projects.map((project) => (
                <label key={project.id} className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/40 px-3 py-2 text-sm text-zinc-200">
                  <input type="checkbox" name="projectIds" value={project.id} />
                  <span>{project.name}</span>
                </label>
              ))}
            </div>
          </div>
          <label className="flex flex-col gap-1 text-sm text-zinc-300">
            Lead project
            <select name="leadProjectId" className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100">
              <option value="">None</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </label>
          <div>
            <button className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-500">
              Save admin user
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-zinc-800 bg-zinc-950/35 p-6">
        <h2 className="text-lg font-semibold text-white">Project managers</h2>
        <div className="mt-4 space-y-3">
          {projectManagers.length > 0 ? projectManagers.map(([discordUserId, entry]) => (
            <article key={discordUserId} className="rounded-xl border border-zinc-800 bg-zinc-900/35 p-4">
              <p className="text-base font-medium text-white">{entry.displayName}</p>
              <p className="mt-1 text-sm text-zinc-500">{discordUserId}</p>
              <p className="mt-3 text-sm text-zinc-300">
                Projects: {entry.projectIds.length > 0 ? entry.projectIds.map((projectId) => projects.find((project) => project.id === projectId)?.name ?? projectId).join(", ") : "None"}
              </p>
              <p className="mt-1 text-sm text-zinc-500">
                Lead project: {entry.leadProjectId ? projects.find((project) => project.id === entry.leadProjectId)?.name ?? entry.leadProjectId : "None"}
              </p>
            </article>
          )) : <p className="text-sm text-zinc-500">No project managers added yet.</p>}
        </div>
      </section>
    </div>
  );
}
