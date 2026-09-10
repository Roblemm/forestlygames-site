import { ColumnHint } from "@/components/admin/ColumnHint";
import { PROJECT_STATUSES } from "@/lib/ops/project-status";

type ProjectOpsFieldsProps = {
  project?: {
    status: string;
    startDate?: string | null;
    originalDeadline?: string | null;
    targetDeadline?: string | null;
    actualReleaseDate?: string | null;
    projectLead?: string | null;
    notes?: string | null;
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
        <ColumnHint helpKey="startDate">Start date</ColumnHint>
        <input name="startDate" type="date" defaultValue={project?.startDate ?? ""} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
      </label>
      <label className="flex flex-col gap-1 text-sm text-zinc-400">
        <ColumnHint helpKey="originalDeadline">Original Deadline</ColumnHint>
        <input name={project ? undefined : "originalDeadline"} type="date" readOnly={!!project} defaultValue={project?.originalDeadline ?? ""} className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100" />
        <span className="text-xs text-zinc-500">{project ? "Fixed baseline from the first known deadline." : "Fixed once set; defaults to Target Deadline."}</span>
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
        </>
      ) : null}
    </>
  );
}
