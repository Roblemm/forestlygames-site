/**
 * Visual primitives for Discord embeds.
 *
 * Discord's ANSI rendering is opt-in via ```ansi code blocks. Escape codes
 * follow the pattern `ESC[<intensity>;<color>m`:
 *   intensity: 0 normal, 1 bold, 2 dim, 4 underline
 *   foreground: 30 gray, 31 red, 32 green, 33 yellow, 34 blue, 35 pink, 36 cyan, 37 white
 *
 * Everything in this module is pure. No I/O.
 */

const ESC = "\u001b";

export const ANSI = {
  RESET: `${ESC}[0m`,
  GRAY: `${ESC}[0;37m`,
  RED: `${ESC}[2;31m`,
  GREEN: `${ESC}[2;32m`,
  YELLOW: `${ESC}[2;33m`,
  BLUE: `${ESC}[2;34m`,
  PINK: `${ESC}[2;35m`,
  CYAN: `${ESC}[2;36m`,
  WHITE: `${ESC}[2;37m`,
  BOLD_RED: `${ESC}[1;31m`,
  BOLD_GREEN: `${ESC}[1;32m`,
  BOLD_YELLOW: `${ESC}[1;33m`,
  BOLD_BLUE: `${ESC}[1;34m`,
  BOLD_PINK: `${ESC}[1;35m`,
  BOLD_CYAN: `${ESC}[1;36m`,
  BOLD_WHITE: `${ESC}[1;37m`,
} as const;

export function paint(color: string, text: string): string {
  return `${color}${text}${ANSI.RESET}`;
}

export function ansiBlock(content: string): string {
  return "```ansi\n" + content + "\n```";
}

export function monoBlock(content: string): string {
  return "```\n" + content + "\n```";
}

/** Pick a color based on usage ratio (paid/cap or alloc/cap). */
export function usageTint(ratio: number): string {
  if (!Number.isFinite(ratio)) return ANSI.GRAY;
  if (ratio > 1) return ANSI.BOLD_RED;
  if (ratio >= 0.9) return ANSI.RED;
  if (ratio >= 0.6) return ANSI.YELLOW;
  return ANSI.GREEN;
}

/**
 * Build a colored progress bar like `███████░░░░░░░  62%`.
 * `width` controls the number of bar segments (visual chars).
 * Returns a single line including the bar and the percent label.
 */
export function coloredBar(value: number, cap: number, width = 16): string {
  if (!Number.isFinite(cap) || cap <= 0) {
    return `${paint(ANSI.GRAY, "░".repeat(width))}  ${paint(ANSI.GRAY, "  n/a")}`;
  }
  const ratio = value / cap;
  const clamped = Math.max(0, Math.min(1, ratio));
  const filled = Math.round(clamped * width);
  const tint = usageTint(ratio);
  const bar = paint(tint, "█".repeat(filled)) + paint(ANSI.GRAY, "░".repeat(width - filled));
  const pct = ratio > 1 ? `${(ratio * 100).toFixed(0)}%` : `${(ratio * 100).toFixed(1)}%`;
  return `${bar}  ${paint(tint, pct.padStart(6))}`;
}

/** Same fill as `coloredBar` but no trailing percent (cleaner for dense tables). */
export function coloredBarNoPercent(value: number, cap: number, width = 16): string {
  if (!Number.isFinite(cap) || cap <= 0) {
    return paint(ANSI.GRAY, "░".repeat(width));
  }
  const ratio = value / cap;
  const clamped = Math.max(0, Math.min(1, ratio));
  const filled = Math.round(clamped * width);
  const tint = usageTint(ratio);
  return paint(tint, "█".repeat(filled)) + paint(ANSI.GRAY, "░".repeat(width - filled));
}

export type StackedSegment = { label: string; value: number; color: string };

/**
 * One-row stacked bar: each segment's width is proportional to its value (values need not sum to cap).
 * Last segment absorbs rounding so the bar always uses `width` characters.
 */
export function stackedProportionalBar(segments: StackedSegment[], width: number): string {
  const vals = segments.map((s) => Math.max(0, s.value));
  const total = vals.reduce((a, b) => a + b, 0);
  if (total <= 0 || width <= 0) {
    return paint(ANSI.GRAY, "░".repeat(Math.max(0, width)));
  }
  let used = 0;
  const parts: string[] = [];
  for (let i = 0; i < segments.length; i++) {
    const isLast = i === segments.length - 1;
    const raw = isLast ? width - used : Math.round((vals[i]! / total) * width);
    const take = Math.max(0, Math.min(raw, width - used));
    parts.push(paint(segments[i]!.color, "█".repeat(take)));
    used += take;
  }
  if (used < width) parts.push(paint(ANSI.GRAY, "░".repeat(width - used)));
  return parts.join("");
}

/** Stacked bar plus a compact legend line per segment (amounts only, no %). */
export function stackedBarWithLegend(segments: StackedSegment[], width: number): string {
  const bar = stackedProportionalBar(segments, width);
  const legend = segments.map((s) => `${paint(s.color, "█")} ${s.label}  ${fmtCompactUsd(s.value)}`).join("\n");
  return [bar, "", legend].join("\n");
}

/**
 * A two-line ANSI block intended to sit inside a single inline embed field.
 * First line is the big value; second is the readable sub-label.
 */
export function heroNumber(value: string, label: string, color: string = ANSI.BOLD_CYAN): string {
  return ansiBlock(`${paint(color, value)}\n${paint(ANSI.GRAY, label)}`);
}

/** Compact USD formatter used in tight table cells. */
export function fmtCompactUsd(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs < 1_000) return `${sign}$${abs.toFixed(0)}`;
  if (abs < 10_000) return `${sign}$${(abs / 1_000).toFixed(2)}K`;
  if (abs < 1_000_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  if (abs < 1_000_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
}

/** Discord native timestamp markup. `R` is relative ("in 3 days"). */
export function relTs(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return `<t:${Math.floor(d.getTime() / 1000)}:R>`;
}

/** Discord native timestamp markup. `D` is the absolute date in viewer locale. */
export function absTs(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return `<t:${Math.floor(d.getTime() / 1000)}:D>`;
}

/** Short weekday + month/day like "Tue · May 12". */
export function shortCalendar(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/** Days between two dates (UTC, by-date). Negative if `then` is in the past. */
export function daysUntil(then: Date | string, now: Date = new Date()): number {
  const t = typeof then === "string" ? new Date(then) : then;
  if (Number.isNaN(t.getTime())) return Number.POSITIVE_INFINITY;
  const oneDay = 24 * 60 * 60 * 1000;
  const ms = t.getTime() - now.getTime();
  return Math.round(ms / oneDay);
}

export type MonoAlign = "left" | "right";
export type MonoColumn = {
  key: string;
  header: string;
  width: number;
  align?: MonoAlign;
};

/** Strip ANSI escape sequences so width math counts visible characters. */
function stripAnsi(value: string): string {
  return value.replace(/\u001b\[[0-9;]*m/g, "");
}

function padCell(value: string, width: number, align: MonoAlign): string {
  const visible = stripAnsi(value);
  if (visible.length === width) return value;
  if (visible.length > width) {
    // Drop ANSI when truncating; alignment matters more than color here.
    return visible.length <= width ? visible : `${visible.slice(0, Math.max(0, width - 1))}…`;
  }
  const pad = " ".repeat(width - visible.length);
  return align === "right" ? `${pad}${value}` : `${value}${pad}`;
}

/**
 * Build a monospace table string. Wrap it yourself in `ansiBlock` or
 * `monoBlock` depending on whether your cells carry ANSI color codes.
 */
export function table(rows: Array<Record<string, string>>, columns: MonoColumn[]): string {
  const lines: string[] = [];
  lines.push(columns.map((c) => padCell(c.header, c.width, c.align ?? "left")).join(" │ "));
  lines.push(columns.map((c) => "─".repeat(c.width)).join("─┼─"));
  for (const row of rows) {
    lines.push(
      columns
        .map((c) => padCell(row[c.key] ?? "", c.width, c.align ?? "left"))
        .join(" │ "),
    );
  }
  return lines.join("\n");
}

/** Same as `table` but the header and divider are colored gray/white for ANSI blocks. */
export function ansiTable(rows: Array<Record<string, string>>, columns: MonoColumn[]): string {
  const headerCells = columns
    .map((c) => padCell(c.header, c.width, c.align ?? "left"))
    .join(" │ ");
  const dividerCells = columns.map((c) => "─".repeat(c.width)).join("─┼─");
  const body = rows.map((row) =>
    columns
      .map((c) => padCell(row[c.key] ?? "", c.width, c.align ?? "left"))
      .join(" │ "),
  );
  return [paint(ANSI.BOLD_WHITE, headerCells), paint(ANSI.GRAY, dividerCells), ...body].join("\n");
}

/** A flag dot used as the leftmost column in status tables. */
export function flag(state: "good" | "warn" | "danger" | "info" | "muted"): string {
  switch (state) {
    case "good":
      return paint(ANSI.GREEN, "●");
    case "warn":
      return paint(ANSI.YELLOW, "●");
    case "danger":
      return paint(ANSI.RED, "●");
    case "info":
      return paint(ANSI.CYAN, "●");
    case "muted":
      return paint(ANSI.GRAY, "●");
  }
}

/** Colored badge used in description copy. */
export function ansiBadge(text: string, state: "good" | "warn" | "danger" | "info" | "muted"): string {
  const map: Record<string, string> = {
    good: ANSI.BOLD_GREEN,
    warn: ANSI.BOLD_YELLOW,
    danger: ANSI.BOLD_RED,
    info: ANSI.BOLD_CYAN,
    muted: ANSI.GRAY,
  };
  return paint(map[state] ?? ANSI.WHITE, text);
}

/** Truncate a string to a max length, adding an ellipsis when cut. */
export function clip(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1))}…`;
}
