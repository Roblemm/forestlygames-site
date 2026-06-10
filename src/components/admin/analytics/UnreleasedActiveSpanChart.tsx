"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { UnreleasedActiveSpan } from "@/lib/analytics/queries";

import { CHART_AXIS_TICK, CHART_GRID_STROKE, CHART_TOOLTIP_STYLE } from "./analytics-chart-theme";

type UnreleasedActiveSpanChartProps = {
  projects: UnreleasedActiveSpan[];
};

export function UnreleasedActiveSpanChart({ projects }: UnreleasedActiveSpanChartProps) {
  if (projects.length === 0) {
    return (
      <p className="rounded-lg border border-zinc-800 bg-zinc-950/40 px-4 py-8 text-center text-sm text-zinc-500">
        All projects are released or cancelled.
      </p>
    );
  }

  const chartData = [...projects]
    .sort((a, b) => a.activeDays - b.activeDays)
    .map((p) => ({
      name: p.name.length > 28 ? `${p.name.slice(0, 26)}…` : p.name,
      fullName: p.name,
      days: p.activeDays,
      status: p.status,
    }));

  const chartHeight = Math.max(200, chartData.length * 36 + 48);

  return (
    <div className="w-full" style={{ height: chartHeight }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={chartData}
          layout="vertical"
          margin={{ top: 8, right: 16, left: 8, bottom: 0 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} horizontal={false} />
          <XAxis
            type="number"
            tick={CHART_AXIS_TICK}
            axisLine={false}
            tickLine={false}
            allowDecimals={false}
            label={{ value: "Days active", position: "insideBottom", offset: -4, fill: "#71717a", fontSize: 11 }}
          />
          <YAxis
            type="category"
            dataKey="name"
            tick={CHART_AXIS_TICK}
            axisLine={false}
            tickLine={false}
            width={120}
          />
          <Tooltip
            contentStyle={CHART_TOOLTIP_STYLE}
            labelStyle={{ color: "#a1a1aa" }}
            cursor={{ fill: "rgba(63, 63, 70, 0.25)" }}
            formatter={(value, _name, item) => [
              `${value} days`,
              `${(item.payload as { fullName: string; status: string }).fullName} (${(item.payload as { status: string }).status})`,
            ]}
          />
          <Bar dataKey="days" fill="#34d399" radius={[0, 4, 4, 0]} maxBarSize={24} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
