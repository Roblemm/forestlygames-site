"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";

import { saveAdvertisingMappingAction, saveAdvertisingPaymentFundingAction } from "@/app/admin/actions/advertising";
import type { getAdvertisingDashboardData } from "@/lib/budget/queries/advertising";

type Dashboard = Awaited<ReturnType<typeof getAdvertisingDashboardData>>;
type Game = Dashboard["games"][number];
type Payment = Dashboard["postResetPayments"][number];

const fieldClass = "mt-1 w-full rounded-lg border border-white/15 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 focus:border-emerald-400 focus:outline-none focus:ring-1 focus:ring-emerald-400";
const saveClass = "rounded-lg bg-emerald-400 px-4 py-2 text-sm font-semibold text-emerald-950 transition hover:bg-emerald-300 disabled:cursor-wait disabled:opacity-60";
const sectionClass = "rounded-2xl border border-white/10 bg-zinc-950/40 p-4 sm:p-5";

function money(value: number | string | null, currency: string) {
  if (value == null) return "—";
  return `${Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;
}

function date(value: string, timeZone = "UTC") {
  return new Date(value).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone });
}

function useSavedForm(action: (form: FormData) => Promise<void>) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setMessage("");
    setError("");
    startTransition(async () => {
      try {
        await action(form);
        setMessage("Saved.");
        router.refresh();
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : "Could not save. Please try again.");
      }
    });
  }
  return { pending, message, error, submit };
}

function FormStatus({ message, error }: { message: string; error: string }) {
  return <>{error ? <p role="alert" className="text-sm text-rose-300">{error}</p> : null}<p role="status" className="text-sm text-emerald-300">{message}</p></>;
}

function GameMapping({ game, projects, studios }: { game: Game; projects: Dashboard["projects"]; studios: Dashboard["studios"] }) {
  const id = useId();
  const [projectId, setProjectId] = useState(game.projectId ?? "");
  const [studioId, setStudioId] = useState(game.studioId ?? "");
  const form = useSavedForm(saveAdvertisingMappingAction);
  const selectedProject = projects.find((project) => project.id === projectId);
  return (
    <details className="mt-2 text-xs text-zinc-400">
      <summary className="w-fit cursor-pointer text-emerald-300 hover:text-emerald-200">{game.projectId ? "Edit game match" : "Match game"}</summary>
      <form onSubmit={form.submit} className="mt-3 min-w-56 space-y-3 rounded-xl border border-white/10 bg-black/20 p-3">
        <input type="hidden" name="sourceAccountId" value={game.sourceAccountId} />
        <input type="hidden" name="universeId" value={game.universeId} />
        <input type="hidden" name="label" value={game.label} />
        <label htmlFor={`${id}-project`} className="block">Game in budget
          <select id={`${id}-project`} name="projectId" className={fieldClass} value={projectId} disabled={form.pending} onChange={(event) => setProjectId(event.target.value)}>
            <option value="">Unmatched</option>
            {projects.map((project) => <option key={project.id} value={project.id}>{project.name} · {studios.find((studio) => studio.id === project.studioId)?.name ?? "Unassigned studio"}</option>)}
          </select>
        </label>
        <label htmlFor={`${id}-studio`} className="block">Studio
          <select id={`${id}-studio`} className={fieldClass} value={selectedProject?.studioId ?? studioId} disabled={Boolean(selectedProject) || form.pending} onChange={(event) => setStudioId(event.target.value)}>
            <option value="">Unassigned</option>
            {studios.map((studio) => <option key={studio.id} value={studio.id}>{studio.name}</option>)}
          </select>
        </label>
        <input type="hidden" name="studioId" value={selectedProject?.studioId ?? studioId} />
        <p>Remembered for every report from this ad account and Roblox universe.</p>
        <button type="submit" disabled={form.pending} className={saveClass}>{form.pending ? "Saving…" : "Save match"}</button>
        <FormStatus {...form} />
      </form>
    </details>
  );
}

function PaymentFunding({ payment }: { payment: Payment }) {
  const id = useId();
  const form = useSavedForm(saveAdvertisingPaymentFundingAction);
  return (
    <details className="mt-2">
      <summary className="w-fit cursor-pointer text-sm text-emerald-300 hover:text-emerald-200">Review funding details</summary>
      <form key={payment.fundingUpdatedAt ?? "new"} onSubmit={form.submit} className="mt-3 space-y-3 rounded-xl border border-white/10 bg-black/20 p-4">
        <input type="hidden" name="paymentId" value={payment.id} />
        <input type="hidden" name="expectedUpdatedAt" value={payment.fundingUpdatedAt ?? ""} />
        <fieldset disabled={form.pending} className="grid gap-3 sm:grid-cols-2">
          <legend className="sr-only">Funding details for payment on {date(payment.paidAt, "America/Indianapolis")}</legend>
          <label htmlFor={`${id}-payer`} className="block text-xs text-zinc-400">Who paid?
            <select id={`${id}-payer`} name="paidBy" defaultValue={payment.paidBy ?? "unknown"} className={fieldClass}>
              <option value="unknown">Unknown</option><option value="business">Business</option><option value="coffee">Coffee</option><option value="loddy">Loddy</option><option value="other">Other</option>
            </select>
          </label>
          <label htmlFor={`${id}-account`} className="block text-xs text-zinc-400">Account / source
            <input id={`${id}-account`} name="accountLabel" maxLength={240} defaultValue={payment.accountLabel ?? ""} placeholder="e.g. Bluevine business card" className={fieldClass} />
          </label>
          <label htmlFor={`${id}-evidence`} className="block text-xs text-zinc-400 sm:col-span-2">Evidence / reference
            <input id={`${id}-evidence`} name="evidence" maxLength={2000} defaultValue={payment.evidence ?? ""} placeholder="Receipt link or bank transaction reference" className={fieldClass} />
          </label>
          <label htmlFor={`${id}-notes`} className="block text-xs text-zinc-400 sm:col-span-2">Funding notes
            <textarea id={`${id}-notes`} name="notes" rows={2} maxLength={4000} defaultValue={payment.notes ?? ""} className={fieldClass} />
          </label>
        </fieldset>
        <p className="text-xs leading-5 text-zinc-500">Adds funding details to this existing payment. Its amount, status, and budget totals stay the same.</p>
        <button type="submit" disabled={form.pending} className={saveClass}>{form.pending ? "Saving…" : "Save funding details"}</button>
        <FormStatus {...form} />
      </form>
    </details>
  );
}

export function AdvertisingPanel({ data }: { data: Dashboard }) {
  const [studio, setStudio] = useState("all");
  const [currency, setCurrency] = useState("all");
  const [period, setPeriod] = useState("all");
  const reportViews = [...new Set(data.games.map((game) => game.reportView))].sort();
  const [reportView, setReportView] = useState<string>(reportViews.includes("Default") ? "Default" : reportViews[0] ?? "Default");
  const currencies = [...new Set(data.games.map((game) => game.currency))].sort();
  const rows = data.games.filter((game) => game.reportView === reportView && (studio === "all" || (studio === "unassigned" ? !game.studioId : game.studioId === studio)) && (currency === "all" || game.currency === currency));
  const amount = (game: Game) => period === "before" ? game.historicalAmount : period === "since" ? game.sinceResetAmount : game.amount;
  const totals = rows.reduce<Record<string, number>>((result, game) => {
    const reportedAmount = amount(game);
    if (reportedAmount == null) return result;
    result[game.currency] = (result[game.currency] ?? 0) + Number(reportedAmount);
    return result;
  }, {});
  const payments = data.postResetPayments.filter((payment) => studio === "all" || data.projects.find((project) => project.id === payment.projectId)?.studioId === studio);
  const expenses = data.expenses.filter((expense) => studio === "all" || data.projects.find((project) => project.id === expense.expenseProjectId)?.studioId === studio);

  return (
    <div className="space-y-7">
      <div className="rounded-2xl border border-amber-300/20 bg-amber-300/[0.045] px-5 py-4 text-sm leading-6 text-amber-100/85">
        Reported advertising costs are attributed to games with <strong className="font-semibold text-amber-100">unknown funding</strong>. They are excluded from existing budget totals and do not establish a funding or repayment obligation. Confirmed payments and their funding details are tracked separately below.
      </div>

      <section className={sectionClass} aria-labelledby="advertising-budgets-title">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><p className="text-[10px] uppercase tracking-[0.2em] text-emerald-300/80">Studio budgets</p><h2 id="advertising-budgets-title" className="mt-1 text-lg font-semibold text-white">Advertising</h2></div>
          <p className="text-xs text-zinc-500">Separate from Overhead</p>
        </div>
        {data.budgets.length ? <div className="mt-4 flex flex-wrap gap-2">{data.budgets.map((budget) => <span key={budget.id} className="rounded-lg border border-emerald-300/15 bg-emerald-300/5 px-3 py-2 text-sm text-emerald-100">{budget.studioName}<span className="mx-2 text-zinc-600">/</span>{budget.name}</span>)}</div> : <p className="mt-3 text-sm text-zinc-500">No Advertising budgets have been created yet.</p>}
      </section>

      <section className={sectionClass} aria-labelledby="reset-title">
        <h2 id="reset-title" className="text-lg font-semibold text-white">Agreed funding baseline</h2>
        {data.baseline ? <div className="mt-3 space-y-2 text-sm leading-6 text-zinc-400">
          <p>Funding-period cutoff: <strong className="text-zinc-100">{date(data.baseline.cutoffAt)}</strong></p>
          <p className="whitespace-pre-wrap text-zinc-200">{data.baseline.agreedPosition}</p>
          {data.baseline.notes ? <p className="whitespace-pre-wrap">{data.baseline.notes}</p> : null}
          {data.baseline.sourceUrl && /^https?:\/\//i.test(data.baseline.sourceUrl) ? <a href={data.baseline.sourceUrl} target="_blank" rel="noreferrer" className="inline-block text-emerald-300 underline decoration-emerald-300/30 underline-offset-4">View reset evidence ↗</a> : null}
        </div> : <p className="mt-3 text-sm text-zinc-500">No agreed funding baseline is recorded. A funding balance will not be inferred from report totals.</p>}
      </section>

      <section aria-labelledby="expense-ledger-title">
        <h2 id="expense-ledger-title" className="text-lg font-semibold text-white">Recorded advertising expenses</h2>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-zinc-500">Actual recorded payments and existing approved or planned costs live in each studio’s Advertising ledger. Original game attribution keeps its tracked allocation usage. Delivery reports below are separate evidence with unknown funding.</p>
        <p className="mt-3 rounded-xl border border-amber-300/15 bg-amber-300/[0.035] px-4 py-3 text-sm leading-6 text-zinc-400"><Link href="/admin/reconciliation" className="text-amber-200 underline decoration-amber-200/30 underline-offset-4">Review bank ad charges awaiting studio / game allocation</Link>. Unmatched Roblox Ads debits remain bank evidence until their allocation is confirmed. Cash charges may fund an ad-account balance; they are separate from reported ad delivery and are not automatically another expense here.</p>
        <div className="mt-4 overflow-x-auto rounded-2xl border border-white/10 bg-zinc-950/40"><table className="w-full min-w-[800px] text-left text-sm"><thead className="border-b border-white/10 bg-white/[0.025] text-[10px] uppercase tracking-wider text-zinc-500"><tr>{["Cost", "Studio / game", "Status", "Recorded paid", "Approved unpaid", "Planned unpaid"].map((label) => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead><tbody className="divide-y divide-white/[0.06]">{expenses.map((expense) => <tr key={expense.commitmentId} className="align-top text-zinc-300"><td className="px-4 py-4"><Link className="font-medium text-white hover:text-emerald-300" href={`/admin/commitments?project=${expense.expenseProjectId}&edit=${expense.commitmentId}`}>{expense.label}</Link>{expense.evidence ? <details className="mt-2 max-w-xs"><summary className="w-fit cursor-pointer text-xs text-zinc-400 hover:text-emerald-300">Source details</summary><p className="mt-2 whitespace-pre-wrap break-words text-xs text-zinc-500">{expense.evidence}</p></details> : null}</td><td className="px-4 py-4">{expense.studioName}<p className="mt-1 text-xs text-zinc-500">{expense.gameProjectName ?? "Unallocated game"}</p></td><td className="px-4 py-4 text-xs">{expense.status}</td><td className="px-4 py-4 tabular-nums text-rose-300">{money(expense.paid, expense.currency)}</td><td className="px-4 py-4 tabular-nums">{money(expense.approved, expense.currency)}</td><td className="px-4 py-4 tabular-nums">{money(expense.planned, expense.currency)}</td></tr>)}{!expenses.length ? <tr><td colSpan={6} className="px-4 py-10 text-center text-zinc-500">No costs in the Advertising expense ledgers yet.</td></tr> : null}</tbody></table></div>
      </section>

      <section aria-labelledby="game-costs-title">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
          <div><h2 id="game-costs-title" className="text-lg font-semibold text-white">Reported game costs</h2><p className="mt-1 text-sm text-zinc-500">One report view at a time. Native currencies and ad credits stay separate.</p></div>
          <div className="flex flex-wrap gap-3">
            <label className="text-xs text-zinc-400">Studio<select className={fieldClass} value={studio} onChange={(event) => setStudio(event.target.value)}><option value="all">All studios</option><option value="unassigned">Unassigned</option>{data.studios.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className="text-xs text-zinc-400">Currency / unit<select className={fieldClass} value={currency} onChange={(event) => setCurrency(event.target.value)}><option value="all">All units</option>{currencies.map((unit) => <option key={unit}>{unit}</option>)}</select></label>
            <label className="text-xs text-zinc-400">Report view<select className={fieldClass} value={reportView} onChange={(event) => setReportView(event.target.value)}>{reportViews.length ? reportViews.map((view) => <option key={view} value={view}>{view === "Default" ? "Account — Default" : "Individual — All users"}</option>) : <option value="Default">No reports yet</option>}</select></label>
            <label className="text-xs text-zinc-400">Period<select className={fieldClass} value={period} onChange={(event) => setPeriod(event.target.value)}><option value="all">All imported dates</option><option value="before" disabled={!data.baseline}>Before cutoff</option><option value="since" disabled={!data.baseline}>Since cutoff</option></select></label>
          </div>
        </div>
        <div className="overflow-x-auto rounded-2xl border border-white/10 bg-zinc-950/40">
          <table className="w-full min-w-[760px] text-left text-sm">
            <caption className="sr-only">Advertising costs reported by game and currency, excluded from budget totals</caption>
            <thead className="border-b border-white/10 bg-white/[0.025] text-[10px] uppercase tracking-wider text-zinc-500"><tr><th className="px-4 py-3">Game / report source</th><th className="px-4 py-3">Studio</th><th className="px-4 py-3">Funding</th><th className="px-4 py-3 text-right">Reported cost</th></tr></thead>
            <tbody className="divide-y divide-white/[0.06]">
              {rows.map((game) => <tr key={`${game.sourceAccountId}:${game.universeId}:${game.currency}:${game.reportView}`} className="align-top text-zinc-300">
                <td className="px-4 py-4"><p className="font-medium text-white">{game.projectId ? <Link className="hover:text-emerald-300" href={`/admin/projects/${game.projectId}`}>{game.projectName ?? game.label}</Link> : game.label}</p><p className="mt-1 text-xs text-zinc-500">{game.label} · Universe {game.universeId}</p><p className="mt-1 max-w-sm break-all text-[11px] text-zinc-600">{game.sourceAccountId} · {game.reportView}</p><GameMapping game={game} projects={data.projects} studios={data.studios} /></td>
                <td className="px-4 py-4">{game.studioName ?? "Unassigned"}</td><td className="px-4 py-4"><span className="rounded-md border border-amber-300/15 bg-amber-300/5 px-2 py-1 text-xs text-amber-200">{game.fundingLabel || "Unknown"}</span></td><td className="px-4 py-4 text-right font-medium tabular-nums text-emerald-200">{money(amount(game), game.currency)}</td>
              </tr>)}
              {!rows.length ? <tr><td colSpan={4} className="px-4 py-12 text-center text-zinc-500">No reported advertising costs in this view.</td></tr> : null}
            </tbody>
          </table>
          {rows.length ? <div className="flex flex-wrap justify-end gap-x-6 gap-y-2 border-t border-white/10 px-4 py-4 text-sm"><span className="text-zinc-500">Reported totals</span>{Object.entries(totals).map(([unit, total]) => <span key={unit} className="tabular-nums text-emerald-200">{money(total, unit)}</span>)}{rows.some((game) => amount(game) == null) ? <span className="text-xs text-zinc-500">Unavailable amounts excluded</span> : null}</div> : null}
        </div>
        <p className="mt-3 text-xs leading-5 text-zinc-500">{data.sourceVarianceNote} Period comparisons use the cutoff date as a reporting boundary; they do not imply a funding agreement for other studios. A dash means the period amount is unavailable.</p>
      </section>

      <section aria-labelledby="funding-title">
        <h2 id="funding-title" className="text-lg font-semibold text-white">Payments since the cutoff</h2>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-zinc-500">Review the payer, account, and evidence for payments already recorded after the cutoff. Saving here only adds funding metadata; it never creates another payment.</p>
        <div className="mt-4 space-y-3">
          {payments.map((payment) => <article key={payment.id} className={sectionClass}><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-sm font-medium text-white">{payment.personLabel}</h3><p className="mt-1 text-xs text-zinc-500">{payment.projectName} · {payment.studioName} · {date(payment.paidAt, "America/Indianapolis")} · {payment.method ?? "Payment method unknown"}</p><p className="mt-2 text-sm text-zinc-400">Payer: <span className="capitalize text-zinc-200">{payment.paidBy ?? "unknown"}</span> · Account: {payment.accountLabel ?? "Unknown"}</p></div><p className="text-sm font-medium tabular-nums text-zinc-200">{money(payment.amount, payment.currency)}</p></div><PaymentFunding payment={payment} /></article>)}
          {!payments.length ? <p className={`${sectionClass} text-sm text-zinc-500`}>{data.baseline ? "No recorded payments since the cutoff in this studio view." : "Record an agreed funding baseline before reviewing payments since the cutoff."}</p> : null}
        </div>
      </section>
    </div>
  );
}
