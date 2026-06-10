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

import type { MonthlySpendData } from "@/lib/analytics/queries";
import { formatUsd } from "@/lib/format-money";

import { CHART_AXIS_TICK, CHART_GRID_STROKE, CHART_TOOLTIP_STYLE, projectColor } from "./analytics-chart-theme";

type MonthlySpendChartProps = {
  data: MonthlySpendData;
};

export function MonthlySpendChart({ data }: MonthlySpendChartProps) {
  if (data.yearTotal <= 0) {
    return (
      <p className="rounded-lg border border-zinc-800 bg-zinc-950/40 px-4 py-8 text-center text-sm text-zinc-500">
        No payments recorded in {data.year}.
      </p>
    );
  }

  const chartRows = data.months.map((month, monthIdx) => {
    const row: Record<string, string | number> = { month };
    for (const series of data.series) {
      row[series.projectName] = series.monthlyAmounts[monthIdx];
    }
    return row;
  });

  return (
    <div className="space-y-3">
      <div className="h-80 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartRows} margin={{ top: 8, right: 8, left: 4, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} vertical={false} />
            <XAxis dataKey="month" tick={CHART_AXIS_TICK} axisLine={{ stroke: CHART_GRID_STROKE }} tickLine={false} />
            <YAxis
              tick={CHART_AXIS_TICK}
              axisLine={false}
              tickLine={false}
              width={56}
              tickFormatter={(v: number) => (v >= 1000 ? `$${(v / 1000).toFixed(0)}k` : `$${v}`)}
            />
            <Tooltip
              contentStyle={CHART_TOOLTIP_STYLE}
              labelStyle={{ color: "#a1a1aa" }}
              cursor={{ fill: "rgba(63, 63, 70, 0.25)" }}
              formatter={(value, name) => [formatUsd(Number(value) || 0), String(name)]}
            />
            <Legend
              wrapperStyle={{ fontSize: "11px", color: "#a1a1aa", paddingTop: "12px" }}
            />
            {data.series.map((series, idx) => (
              <Bar
                key={series.projectId}
                dataKey={series.projectName}
                stackId="spend"
                fill={projectColor(idx)}
                maxBarSize={48}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p className="text-right text-sm text-zinc-500">
        Year total: <span className="font-medium tabular-nums text-zinc-300">{formatUsd(data.yearTotal)}</span>
      </p>
    </div>
  );
}
