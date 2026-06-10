export function AdminSectionSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="animate-pulse space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/30 p-4">
      <div className="h-5 w-40 rounded bg-zinc-800/80" />
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-8 rounded bg-zinc-800/50" />
      ))}
    </div>
  );
}
