import { createHash } from "node:crypto";
import { adDate, requiredAdText } from "./advertising";
import { parseAmount } from "./money";

export const BANK_REVIEW_STATUSES = ["unreviewed","explained","needs_review"] as const;
export const BANK_CATEGORIES = ["unclassified","funding_received","interest","expense","personal_repaid","transfer"] as const;
export type BankReviewStatus = typeof BANK_REVIEW_STATUSES[number];
export type BankCategory = typeof BANK_CATEGORIES[number];
export type BankMatchStatus = "candidate" | "confirmed";
export type BankTransactionInput = {bookedDate:string;description:string;amount:string;bankReference?:string|null};
export type NormalizedBankTransaction = {fingerprint:string;bookedDate:string;description:string;amount:string;bankReference:string|null};
export function signedBankAmount(raw: string): string {
  const v=requiredAdText(raw,"bank amount",40);
  const negative=v.startsWith("-");
  const amount=parseAmount(negative?v.slice(1):v);
  return negative && amount!=="0.00" ? "-"+amount : amount;
}
export function bankCents(amount:string):bigint {
  const normalized=signedBankAmount(amount);
  return BigInt(normalized.replace(".",""));
}
export function bankDecimal(cents:bigint):string {
  const sign=cents<BigInt(0)?"-":""; const absolute=cents<BigInt(0)?-cents:cents;
  return sign+(absolute/BigInt(100)).toString()+"."+(absolute%BigInt(100)).toString().padStart(2,"0");
}
const normalizedDescription=(v:string)=>v.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
/** Filename and unreliable Balance cells never form transaction identity. */
export function normalizeBankTransactions(account:string, input:BankTransactionInput[]):NormalizedBankTransaction[] {
  const key=requiredAdText(account,"bank account key",100);
  if(!Array.isArray(input)||!input.length||input.length>5000)throw Error("Import between 1 and 5,000 bank rows.");
  const found=new Set<string>();
  return input.map(row=>{
    const bookedDate=adDate(row.bookedDate), description=requiredAdText(row.description,"bank description",2000);
    const amount=signedBankAmount(row.amount);
    if(amount==="0.00")throw Error("A bank transaction must have a nonzero amount.");
    const bankReference=row.bankReference?.trim()||null;
    if(bankReference && bankReference.length>250)throw Error("Bank reference is too long.");
    const identity=bankReference?["bank-reference",key,bankReference]:["date-description-amount",key,bookedDate,normalizedDescription(description),amount];
    const fingerprint=createHash("sha256").update(JSON.stringify(identity)).digest("hex");
    if(found.has(fingerprint))throw Error("Ambiguous duplicate bank rows. Check whether these are separate transactions and supply bank transaction references before importing.");
    found.add(fingerprint);
    return {fingerprint,bookedDate,description,amount,bankReference};
  });
}
export type BankPaymentOption={id:string;personLabel:string;project:string;amount:string;paidAt:string;method:string|null};
export type BankMatch={paymentId:string;amount:string;status:BankMatchStatus;evidence:string;notes:string|null;updatedAt:string;personLabel:string;project:string;paymentAmount:string};
export type BankTransaction={id:string;fingerprint:string;bookedDate:string;description:string;amount:string;sourceFilename:string;sourceHash:string;reviewStatus:BankReviewStatus;category:BankCategory;reviewNotes:string|null;reviewEvidence:string|null;updatedAt:string;matches:BankMatch[];confirmedAmount:string;unmatchedAmount:string;matchStatus:"matched"|"partial"|"candidate"|"explained"|"unreviewed"|"needs_review"};
export type BankReconciliationData={
  accounts:Array<{key:string;label:string}>;
  account:null|{key:string;label:string;cutoffDate:string;openingBalance:string;verifiedBalance:string;asOfDate:string;balanceEvidence:string;openingEvidence:string;notes:string|null};
  totals:null|{credits:string;debits:string;receivedFunding:string;interest:string;calculatedBalance:string;statementDifference:string;recordedPayments:string;recordedPaymentEstimate:string;recordsVsStatement:string;personalExplainedDebits:string;afterPersonalExplanations:string;unmatchedDebitAmount:string;candidateRows:number;unreviewedRows:number;matchedRows:number};
  transactions:BankTransaction[];payments:BankPaymentOption[];agreedPosition:string|null;
};
