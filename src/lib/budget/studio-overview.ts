import { cents } from "./money";

export function studioBudgetState(paid:number, owed:number, future:number, cap:number) {
  const existing = cents(paid) + cents(owed);
  return {
    overallOver: Math.max(0, existing + cents(future) - cents(cap)) / 100,
    billsOutsideBudget: Math.min(cents(owed), Math.max(0, existing - cents(cap))) / 100,
    paidOver: Math.max(0, cents(paid) - cents(cap)) / 100,
  };
}

/** Category separation never excludes costs from the studio overview. */
export function studioOverviewTotals(categories: Array<{paid:number;approved:number;planned:number}>, remainingGameReservations:number) {
  const paid = categories.reduce((sum,c)=>sum+cents(c.paid),0);
  const owed = categories.reduce((sum,c)=>sum+cents(c.approved),0);
  const planned = categories.reduce((sum,c)=>sum+cents(c.planned),0);
  return {paid:paid/100, owed:owed/100, planned:planned/100, used:(paid+owed)/100,
    future:(planned+cents(remainingGameReservations))/100};
}
