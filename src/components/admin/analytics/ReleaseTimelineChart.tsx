"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { ReleaseTimelineMonth } from "@/lib/analytics/queries";

import { CHART_AXIS_TICK, CHART_GRID_STROKE, CHART_TOOLTIP_STYLE } from "./analytics-chart-theme";

type ReleaseTimelineChartProps = {
  monthly: ReleaseTimelineMonth[];
};

export function ReleaseTimelineChart({ monthly }: ReleaseTimelineChartProps) {
  const data = monthly.map((m) => ({
    month: m.monthLabel,
    Released: m.actualCount,
    Planned: m.targetCount,
  }));

  const hasData = data.some((d) => d.Released > 0 || d.Planned > 0);

  if (!hasData) {
    return (
      <p className="rounded-lg border border-zinc-800 bg-zinc-950/40 px-4 py-8 text-center text-sm text-zinc-500">
        No release dates or target deadlines set for this year. Add{" "}
        <code className="rounded bg-zinc-900 px-1 text-xs">target_deadline</code> or{" "}
        <code className="rounded bg-zinc-900 px-1 text-xs">actual_release_date</code> on projects.
      </p>
    );
  }

  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} vertical={false} />
          <XAxis dataKey="month" tick={CHART_AXIS_TICK} axisLine={{ stroke: CHART_GRID_STROKE }} tickLine={false} />
          <YAxis
            allowDecimals={false}
            tick={CHART_AXIS_TICK}
            axisLine={false}
            tickLine={false}
            width={32}
          />
          <Tooltip
            contentStyle={CHART_TOOLTIP_STYLE}
            labelStyle={{ color: "#a1a1aa" }}
            cursor={{ fill: "rgba(63, 63, 70, 0.25)" }}
          />
          <Legend
            wrapperStyle={{ fontSize: "12px", color: "#a1a1aa", paddingTop: "12px" }}
          />
          <Bar dataKey="Released" fill="#34d399" radius={[4, 4, 0, 0]} maxBarSize={40} />
          <Bar dataKey="Planned" fill="#818cf8" radius={[4, 4, 0, 0]} maxBarSize={40} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
