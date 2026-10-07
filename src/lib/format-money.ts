import { isRobux } from "@/lib/budget/currency";

export function formatUsd(value: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatRobux(value: number): string {
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value)} Robux`;
}

/** Two-decimal default for money inputs (matches DB numeric strings). */
export function toMoneyInputString(value: string | null | undefined): string {
  if (value == null || value === "") return "";
  const n = Number.parseFloat(String(value).replace(/,/g, ""));
  if (!Number.isFinite(n)) return "";
  return n.toFixed(2);
}

/** Parse DB / form numeric strings to number (client-safe). */
export function moneyToNumber(value: string | null | undefined): number {
  if (value == null || value === "") return 0;
  const n = Number(String(value).replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

/** Format a stored commitment/payment amount in its native currency. */
export function formatNativeMoney(value: number, currency: string | null | undefined): string {
  return isRobux(currency) ? formatRobux(value) : formatUsd(value);
}
