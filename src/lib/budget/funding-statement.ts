import type { GmgFunding } from "./funding";
import { cents } from "./money";
import { formatUsd } from "@/lib/format-money";

/** A statement of outstanding funding, not an expense list or evidence of a transfer. */
export function buildCoffeeFundingStatement(funding:GmgFunding,dateLabel:string) {
  const lines=["# Coffee funding breakdown",`As recorded on ${dateLabel}`,"",`**Total still owed: ${formatUsd(Number(funding.outstandingAmount))}**`,"", "## Categories"];
  for(const item of funding.promiseItems){
    const remaining=(cents(item.promisedAmount)-cents(item.receivedAmount))/100;
    lines.push("",`### ${item.label}`,`- Promised: ${formatUsd(Number(item.promisedAmount))}`,`- Received against this category: ${formatUsd(Number(item.receivedAmount))}`,`- Still owed: ${formatUsd(remaining)}`);
    if(item.notes)lines.push("",item.notes);
  }
  lines.push("","## Totals",`- Promised funding: ${formatUsd(Number(funding.promisedAmount))}`,`- Received against the categories above: ${formatUsd(Number(funding.receivedAmount))}`,`- **Still owed: ${formatUsd(Number(funding.outstandingAmount))}**`,"","These amounts are funding owed to the studio. Historical contractor costs explain the reset agreement; they are not being charged a second time. The separate $3,000 funding was already received and is excluded from this statement. Unreceived funding is excluded from the spendable budget.");
  return lines.join("\n")+"\n";
}
