import { AdminSectionSkeleton } from "@/components/admin/AdminSectionSkeleton";

export default function AnalyticsLoading() {
  return (
    <div className="space-y-12 pb-16">
      <div className="h-8 w-48 animate-pulse rounded bg-zinc-800/80" />
      <AdminSectionSkeleton rows={6} />
      <AdminSectionSkeleton rows={8} />
      <AdminSectionSkeleton rows={6} />
    </div>
  );
}
