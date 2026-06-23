function CardSkeleton() {
  return (
    <div className="animate-pulse rounded-xl border border-zinc-800 bg-zinc-950/40 p-3 sm:p-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-stretch justify-between gap-3">
          <div className="min-w-[16rem] flex-1">
            <div className="flex items-center gap-2">
              <div className="h-5 w-16 rounded bg-zinc-800/80" />
              <div className="h-5 w-20 rounded bg-zinc-800/60" />
            </div>
            <div className="mt-3 h-6 w-3/4 rounded bg-zinc-800/80" />
          </div>
          <div className="flex flex-wrap items-stretch gap-2 sm:justify-end">
            <div className="min-h-12 w-[6.75rem] rounded-lg bg-zinc-800/70" />
            <div className="min-h-12 w-[6.75rem] rounded-lg bg-zinc-800/60" />
            <div className="min-h-12 w-[6.75rem] rounded-lg bg-zinc-800/60" />
            <div className="min-h-12 w-[6.75rem] rounded-lg bg-zinc-800/60" />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="h-4 rounded bg-zinc-800/50" />
          <div className="h-4 rounded bg-zinc-800/50" />
          <div className="h-4 rounded bg-zinc-800/50" />
          <div className="h-4 rounded bg-zinc-800/50" />
          <div className="h-4 rounded bg-zinc-800/50" />
          <div className="h-4 rounded bg-zinc-800/50" />
        </div>
      </div>
    </div>
  );
}

export default function ProjectsLoading() {
  return (
    <div className="space-y-6">
      <div className="h-8 w-48 animate-pulse rounded bg-zinc-800/80" />
      <div className="space-y-3">
        {Array.from({ length: 6 }, (_, i) => (
          <CardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}
