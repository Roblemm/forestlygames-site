import { AdminSectionSkeleton } from "@/components/admin/AdminSectionSkeleton";

export default function ActivityLoading() {
  return (
    <div className="space-y-6">
      <div className="h-8 w-32 animate-pulse rounded bg-zinc-800/80" />
      <AdminSectionSkeleton rows={12} />
    </div>
  );
}
