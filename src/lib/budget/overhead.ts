import { cents, parseAmount } from "./money";

export type OverheadCadence = "monthly" | "quarterly" | "yearly";
export type OverheadUnit = "USD" | "ROBUX";
export type OverheadSchedule = {
  id: string; projectId: string; commitmentId: string | null; name: string; amount: string;
  currency: OverheadUnit; cadence: OverheadCadence; startsOn: string; endsOn: string | null;
  active: boolean; sourceEvidence: string; notes: string | null; updatedAt: string; updatedBy: string;
};
export type OverheadCommitment = {
  id: string; projectId: string; projectName: string; studioName: string; label: string;
  amount: string; currency: string; status: string; dueDate: string | null; paid: string; pending: string; notes?:string|null;
};
export type OverheadPayment = {
  id: string; commitmentId: string; projectId: string; label: string; projectName: string; studioName: string;
  amount: string; currency: string; paidOn: string; method: string | null;
};
export type OverheadDashboardData = {
  today: string; projects: Array<{ id: string; name: string; studioName: string; studioId?: string }>;
  schedules: OverheadSchedule[]; commitments: OverheadCommitment[]; payments: OverheadPayment[];
};
export type OverheadOccurrence = {
  scheduleId: string; projectId: string; name: string; currency: OverheadUnit; dueOn: string;
  scheduled: number; coveredByPayments: number; coveredByOpenCommitment: number; forecast: number | null;
  needsReview: boolean; blockedReason: string | null;
};

export function overheadDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(`${value}T00:00:00Z`)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value || value < "1900-01-01") throw new Error("Use a valid YYYY-MM-DD date.");
  return value;
}
export function normalizeOverheadSchedule(input: Omit<OverheadSchedule, "updatedAt" | "updatedBy">) {
  const name = input.name.trim(), sourceEvidence = input.sourceEvidence.trim();
  if (!name || name.length > 240) throw new Error("Enter a schedule name of up to 240 characters.");
  if (!sourceEvidence || sourceEvidence.length > 4000) throw new Error("Add source evidence for this recurring estimate (up to 4,000 characters).");
  if (!["monthly", "quarterly", "yearly"].includes(input.cadence)) throw new Error("Choose monthly, quarterly, or yearly.");
  if (input.currency !== "USD" && input.currency !== "ROBUX") throw new Error("Keep USD and Robux schedules separate.");
  const startsOn = overheadDate(input.startsOn), endsOn = input.endsOn ? overheadDate(input.endsOn) : null;
  if (endsOn && endsOn < startsOn) throw new Error("End date must be on or after the start date.");
  if (input.notes && input.notes.length > 4000) throw new Error("Notes must be under 4,000 characters.");
  return { ...input, name, sourceEvidence, startsOn, endsOn, amount: parseAmount(input.amount, true), notes: input.notes?.trim() || null };
}

function monthIndex(date: string) { return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1; }
function monthDate(index: number, day = 1) {
  const year = Math.floor(index / 12), month = index % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}
export function overheadHorizon(today: string, months: number) {
  overheadDate(today);
  if (![1, 2, 3, 12].includes(months)) throw new Error("Choose a 1, 2, 3, or 12 month horizon.");
  const month = monthIndex(today);
  return { startsOn: monthDate(month), endsBefore: monthDate(month + months) };
}
export function openOverheadAmount(line: OverheadCommitment) {
  return ["APPROVED", "PLANNED"].includes(line.status) ? Math.max(cents(line.amount) - cents(line.paid), 0) / 100 : 0;
}

/** Explicit commitment links deduplicate paid/open amounts within each recurrence period. No ledger writes. */
export function overheadOccurrenceKey(scheduleId:string,dueOn:string){return `[overhead:${scheduleId}:${dueOn}]`;}
export function forecastOverhead(data: OverheadDashboardData, months: number, includeUnpaidPast=false): OverheadOccurrence[] {
  const horizon = overheadHorizon(data.today, months), lastMonth = monthIndex(horizon.endsBefore);
  const results: OverheadOccurrence[] = [];
  for (const schedule of data.schedules) {
    if (!schedule.active) continue;
    const step = schedule.cadence === "monthly" ? 1 : schedule.cadence === "quarterly" ? 3 : 12;
    const first = monthIndex(schedule.startsOn), day = Number(schedule.startsOn.slice(8, 10));
    const offset = includeUnpaidPast?0:Math.max(0, Math.floor((monthIndex(horizon.startsOn) - first) / step));
    for (let index = first + offset * step; index < lastMonth; index += step) {
      const dueOn = monthDate(index, day), periodStart = monthDate(index), periodEnd = monthDate(index + step);
      if ((!includeUnpaidPast&&dueOn < data.today) || dueOn < schedule.startsOn || (schedule.endsOn && dueOn > schedule.endsOn)) continue;
      const key=overheadOccurrenceKey(schedule.id,dueOn), explicit=data.commitments.filter(line=>line.projectId===schedule.projectId&&line.currency.trim().toUpperCase()===schedule.currency&&line.notes?.includes(key));
      if(explicit.length){
        const paid=explicit.reduce((sum,line)=>sum+cents(line.paid),0),open=explicit.reduce((sum,line)=>sum+Math.round(openOverheadAmount(line)*100),0),cancelled=explicit.every(line=>line.status==='CANCELLED');
        results.push({scheduleId:schedule.id,projectId:schedule.projectId,name:schedule.name,currency:schedule.currency,dueOn,scheduled:Number(schedule.amount),coveredByPayments:paid/100,coveredByOpenCommitment:open/100,forecast:cancelled?0:Math.max(cents(schedule.amount)-paid-open,0)/100,needsReview:false,blockedReason:null});continue;
      }
      const linked = schedule.commitmentId ? data.commitments.find((line) => line.id === schedule.commitmentId && line.projectId === schedule.projectId && line.currency.trim().toUpperCase() === schedule.currency) : undefined;
      const paid = schedule.commitmentId ? data.payments.filter((payment) => payment.commitmentId === schedule.commitmentId && payment.projectId === schedule.projectId && payment.currency.trim().toUpperCase() === schedule.currency && payment.paidOn >= periodStart && payment.paidOn < periodEnd).reduce((sum, payment) => sum + cents(payment.amount), 0) : 0;
      const open = linked?.dueDate && linked.dueDate >= periodStart && linked.dueDate < periodEnd ? Math.round(openOverheadAmount(linked) * 100) : 0;
      const scheduled = cents(schedule.amount);
      const undatedOpen = Boolean(linked && !linked.dueDate && openOverheadAmount(linked) > 0);
      const needsReview = !linked || undatedOpen;
      results.push({ scheduleId: schedule.id, projectId: schedule.projectId, name: schedule.name, currency: schedule.currency, dueOn, scheduled: scheduled / 100, coveredByPayments: paid / 100, coveredByOpenCommitment: open / 100, forecast: undatedOpen ? null : Math.max(scheduled - paid - open, 0) / 100, needsReview, blockedReason: undatedOpen ? "Linked open commitment needs a due date before its period can be allocated." : null });
    }
  }
  return results.sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.name.localeCompare(b.name));
}
