export type PaymentStatus = "Recorded" | "Pending";

function normalizePaymentStatus(value: string): PaymentStatus {
  const v = value.trim().toLowerCase();
  if (v === "pending") return "Pending";
  if (v === "recorded") return "Recorded";
  return "Recorded";
}

export function parsePaymentStatus(value: string | null | undefined): PaymentStatus {
  return normalizePaymentStatus(String(value ?? ""));
}
