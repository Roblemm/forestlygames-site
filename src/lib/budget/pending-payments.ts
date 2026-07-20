import { sql } from "drizzle-orm";

import type { Db } from "@/db";
import { payments } from "@/db/schema";

type PendingPaymentValues = {
  commitmentId: string;
  amount: string;
  paidAt: Date;
  method?: string | null;
  reference?: string | null;
  notes?: string | null;
};

export async function replacePendingPayment(db: Db, values: PendingPaymentValues) {
  return db
    .insert(payments)
    .values({ ...values, status: "Pending" })
    .onConflictDoUpdate({
      target: payments.commitmentId,
      targetWhere: sql`${payments.status} = 'Pending'`,
      set: {
        amount: values.amount,
        paidAt: values.paidAt,
        method: values.method ?? null,
        reference: values.reference ?? null,
        notes: values.notes ?? null,
        status: "Pending",
      },
    });
}
