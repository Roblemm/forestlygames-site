import Link from "next/link";
import { formatUsd } from "@/lib/format-money";
export function FinancePageHeader({owed,overdue,reviews}: {owed:number;overdue:number;reviews:number}) {
  return <header className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div><p className="text-xs uppercase tracking-widest text-zinc-400">Studio overview</p><h1 className="mt-2 text-3xl font-semibold text-white">Finances</h1></div>
      <Link href="/admin/payments" className="rounded-lg bg-zinc-100 px-4 py-3 text-sm font-semibold text-zinc-950 hover:bg-white">Record a payment</Link>
    </div>
    <div className="flex flex-wrap gap-x-6 gap-y-3 border-y border-zinc-800 py-4 text-sm text-zinc-400">
      <Link href="/admin/commitments" className="hover:text-white">All studios owed: <strong className="font-medium text-white">{formatUsd(owed)}</strong></Link>
      <Link href="/admin/commitments" className={`underline underline-offset-4 ${overdue > 0 ? "text-red-300 hover:text-red-200" : "text-zinc-400 hover:text-white"}`}>{overdue} overdue {overdue === 1 ? "payment" : "payments"}</Link>
      <Link href="/admin/commitments" className={`underline underline-offset-4 ${reviews > 0 ? "text-amber-300 hover:text-amber-200" : "text-zinc-400 hover:text-white"}`}>{reviews} {reviews === 1 ? "agreement" : "agreements"} to review</Link>
    </div>
  </header>;
}
