import { AdminSectionSkeleton } from "@/components/admin/AdminSectionSkeleton";

export default function ResourcesLoading() {
  return (
    <div className="space-y-6">
      <div className="h-8 w-36 animate-pulse rounded bg-zinc-800/80" />
      <AdminSectionSkeleton rows={6} />
    </div>
  );
}
