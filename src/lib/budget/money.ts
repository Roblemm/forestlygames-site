/** Exact cents within the numeric(14,2) database range. */
export function parseAmount(raw: string, positive = false): string {
  const value = raw.trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(value))
    throw new Error(
      "Enter a non-negative amount with at most two decimal places.",
    );
  const [whole, fraction = ""] = value.replaceAll(",", "").split(".");
  const cents = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
  if (cents > BigInt("99999999999999") || (positive && cents === BigInt(0)))
    throw new Error(
      positive
        ? "Payment must be greater than zero and within the supported range."
        : "Amount is too large.",
    );
  return (
    (cents / BigInt(100)).toString() +
    "." +
    (cents % BigInt(100)).toString().padStart(2, "0")
  );
}
export function cents(value: string | number | null | undefined): number {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n) || !Number.isSafeInteger(Math.round(n * 100)))
    throw new Error("Invalid financial amount");
  return Math.round(n * 100);
}
export function lineBalance(
  amount: string | number,
  paid: string | number,
  status: string,
) {
  const difference = cents(amount) - cents(paid);
  return {
    approved: status === "APPROVED" ? Math.max(difference, 0) : 0,
    planned: status === "PLANNED" ? Math.max(difference, 0) : 0,
    excess: Math.max(-difference, 0),
  };
}
