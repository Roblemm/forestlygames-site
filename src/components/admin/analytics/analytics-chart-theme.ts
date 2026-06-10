export const CHART_COLORS = [
  "#34d399",
  "#818cf8",
  "#f472b6",
  "#fbbf24",
  "#38bdf8",
  "#a78bfa",
  "#fb7185",
  "#4ade80",
  "#60a5fa",
  "#e879f9",
  "#f97316",
  "#2dd4bf",
] as const;

export const CHART_AXIS_TICK = { fill: "#71717a", fontSize: 12 };
export const CHART_GRID_STROKE = "#3f3f46";
export const CHART_TOOLTIP_STYLE = {
  backgroundColor: "rgba(9, 9, 11, 0.95)",
  border: "1px solid rgba(63, 63, 70, 0.8)",
  borderRadius: "8px",
  color: "#fafafa",
  fontSize: "12px",
};

export function projectColor(index: number): string {
  return CHART_COLORS[index % CHART_COLORS.length];
}
