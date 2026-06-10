import { AdminSectionSkeleton } from "@/components/admin/AdminSectionSkeleton";

export default function PaymentsLoading() {
  return (
    <div className="space-y-6">
      <div className="h-8 w-36 animate-pulse rounded bg-zinc-800/80" />
      <AdminSectionSkeleton rows={10} />
    </div>
  );
}
