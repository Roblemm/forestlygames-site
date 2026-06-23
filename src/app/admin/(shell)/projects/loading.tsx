function CardSkeleton() {
  return (
    <div className="animate-pulse rounded-xl border border-zinc-800 bg-zinc-950/40 p-4">
      <div className="grid gap-4 xl:grid-cols-[minmax(18rem,1.15fr)_minmax(0,1.85fr)] xl:items-center 2xl:grid-cols-[minmax(20rem,1.15fr)_minmax(36rem,1.9fr)_auto]">
        <div>
          <div className="flex items-center gap-2">
            <div className="h-5 w-16 rounded bg-zinc-800/80" />
            <div className="h-5 w-20 rounded bg-zinc-800/60" />
          </div>
          <div className="mt-3 h-6 w-3/4 rounded bg-zinc-800/80" />
        </div>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="h-4 rounded bg-zinc-800/50" />
          <div className="h-4 rounded bg-zinc-800/50" />
          <div className="h-4 rounded bg-zinc-800/50" />
          <div className="h-4 rounded bg-zinc-800/50" />
          <div className="h-4 rounded bg-zinc-800/50" />
          <div className="h-4 rounded bg-zinc-800/50" />
        </div>
        <div className="flex flex-wrap gap-2 xl:col-span-2 2xl:col-span-1 2xl:justify-end">
          <div className="h-8 w-16 rounded-lg bg-zinc-800/70" />
          <div className="h-8 w-24 rounded-lg bg-zinc-800/60" />
          <div className="h-8 w-20 rounded-lg bg-zinc-800/60" />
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
