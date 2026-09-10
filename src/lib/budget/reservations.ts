import { cents } from "./money";

/** Unused allocations are protected per project; another project's overrun cannot consume them. */
export function remainingReservations(rows: Array<{ budget: number; paid: number; approved: number; planned: number }>) {
  return rows.reduce((total, row) => total + Math.max(0,
    cents(row.budget) - cents(row.paid) - cents(row.approved) - cents(row.planned)), 0) / 100;
}
