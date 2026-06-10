"use client";

import dynamic from "next/dynamic";

function ChartSkeleton() {
  return <div className="h-64 animate-pulse rounded-lg bg-zinc-800/50" />;
}

export const MonthlySpendChart = dynamic(
  () => import("./MonthlySpendChart").then((m) => ({ default: m.MonthlySpendChart })),
  { loading: ChartSkeleton },
);

export const ReleaseTimelineChart = dynamic(
  () => import("./ReleaseTimelineChart").then((m) => ({ default: m.ReleaseTimelineChart })),
  { loading: ChartSkeleton },
);

export const UnreleasedActiveSpanChart = dynamic(
  () => import("./UnreleasedActiveSpanChart").then((m) => ({ default: m.UnreleasedActiveSpanChart })),
  { loading: ChartSkeleton },
);
