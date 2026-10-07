/** Commitments and payments are stored in the commitment's native currency. */
export const DEFAULT_ROBUX_TO_USD = 0.0035;

export function isRobux(currency: string | null | undefined): boolean {
  return currency?.trim().toUpperCase() === "ROBUX";
}

export function robuxToUsdRate(value: unknown): number {
  const rate = Number(value);
  return Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_ROBUX_TO_USD;
}

/** Keep sub-cent precision until a USD total is formatted or rounded. */
export function amountToUsd(amount: number, currency: string | null | undefined, rate: number): number {
  return isRobux(currency) ? amount * robuxToUsdRate(rate) : amount;
}
