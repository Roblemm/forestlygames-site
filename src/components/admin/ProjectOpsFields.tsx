import { ColumnHint } from "@/components/admin/ColumnHint";
import { PROJECT_PRIORITIES, PROJECT_STATUSES } from "@/lib/ops/project-status";

type ProjectOpsFieldsProps = {
  project?: {
    status: string;
    startDate?: string | null;
    targetDeadline?: string | null;
    actualReleaseDate?: string | null;
    projectLead?: string | null;
    priority?: string | null;
    notes?: string | null;
    internalNotes?: string | null;
    lastUpdate?: string | null;
  };
  showNotes?: boolean;
};

export function ProjectOpsFields({ project, showNotes = false }: ProjectOpsFieldsProps) {
  return (
    <>
      <p className="sm:col-span-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-500">Operations</p>
      <label className="flex flex-col gap-1 text-sm text-zinc-400">
        <ColumnHint helpKey="status">Status</ColumnHint>
        <select name="status" defaultValue={project?.status ?? "Active"} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100">
          {PROJECT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm text-zinc-400">
        <ColumnHint helpKey="priority">Priority</ColumnHint>
        <select name="priority" defaultValue={project?.priority ?? "normal"} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100">
          {PROJECT_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p.charAt(0).toUpperCase() + p.slice(1)}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm text-zinc-400">
        <ColumnHint helpKey="startDate">Start date</ColumnHint>
        <input name="startDate" type="date" defaultValue={project?.startDate ?? ""} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
      </label>
      <label className="flex flex-col gap-1 text-sm text-zinc-400">
        <ColumnHint helpKey="targetDeadline">Target deadline</ColumnHint>
        <input name="targetDeadline" type="date" defaultValue={project?.targetDeadline ?? ""} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
      </label>
      <label className="flex flex-col gap-1 text-sm text-zinc-400">
        <ColumnHint helpKey="actualReleaseDate">Actual release date</ColumnHint>
        <input name="actualReleaseDate" type="date" defaultValue={project?.actualReleaseDate ?? ""} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
      </label>
      <label className="flex flex-col gap-1 text-sm text-zinc-400">
        <ColumnHint helpKey="projectLead">Project lead</ColumnHint>
        <input name="projectLead" defaultValue={project?.projectLead ?? ""} placeholder="Name or handle" className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
      </label>
      {showNotes ? (
        <>
          <label className="flex flex-col gap-1 text-sm text-zinc-400 sm:col-span-2">
            <ColumnHint helpKey="projectNotes">Project notes</ColumnHint>
            <textarea name="notes" rows={3} defaultValue={project?.notes ?? ""} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400 sm:col-span-2">
            <ColumnHint helpKey="internalNotes">Internal notes</ColumnHint>
            <textarea name="internalNotes" rows={2} defaultValue={project?.internalNotes ?? ""} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-zinc-400 sm:col-span-2">
            <ColumnHint helpKey="lastUpdate">Last update</ColumnHint>
            <input name="lastUpdate" defaultValue={project?.lastUpdate ?? ""} placeholder="Latest status blurb" className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
          </label>
        </>
      ) : null}
    </>
  );
}
