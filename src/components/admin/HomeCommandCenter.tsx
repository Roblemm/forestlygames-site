import { FinancePageHeader } from "./FinancePageHeader";
import { getCachedAgreementNeedsReview, getCachedHomeCommandStats } from "@/lib/admin/cached/overview";

export async function HomeCommandCenter() {
  const [agreements, stats] = await Promise.all([getCachedAgreementNeedsReview(), getCachedHomeCommandStats()]);
  return <FinancePageHeader owed={stats.stillOweTotalUsd} overdue={stats.overdueCount} reviews={agreements.length} />;
}
