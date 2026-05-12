export default function AdminShellLoading() {
  return (
    <div>
      <div className="mb-8 h-10 w-64 animate-pulse rounded-lg bg-zinc-800/80" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="h-36 animate-pulse rounded-xl bg-zinc-800/60 lg:col-span-2" />
        <div className="h-36 animate-pulse rounded-xl bg-zinc-800/40" />
      </div>
      <div className="mt-10 h-64 animate-pulse rounded-xl bg-zinc-800/50" />
      <p className="mt-4 text-xs text-zinc-500">Loading admin…</p>
    </div>
  );
}
