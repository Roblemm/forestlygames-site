import {and,asc,eq,gte,lte,sql} from "drizzle-orm";
import {getDb,type Db} from "@/db";
import {bankReconciliationAccounts,bankTransactions,bankPaymentMatches,payments,commitments,projects,financeReconciliationBaselines} from "@/db/schema";
import {adDate,requiredAdText} from "../advertising";
import {parseAmount} from "../money";
import {BANK_CATEGORIES,BANK_REVIEW_STATUSES,bankCents,bankDecimal,normalizeBankTransactions,signedBankAmount,type BankTransactionInput,type BankMatchStatus,type BankCategory,type BankReviewStatus,type BankReconciliationData,type BankTransaction} from "../bank-reconciliation";

function bankWriteError(error:unknown):never {
  const message=(error as {cause?:{message?:string}})?.cause?.message;
  if(message&&/^(Imported bank money|Only a bank debit|Match an existing recorded|Allocation exceeds|Confirmed allocations|An explained bank|Personal repayment|A settled personal debit|Received funds|Preserve the original bank|Payment link identity)/.test(message))throw Error(message);
  throw Error("Could not save bank reconciliation. Refresh and review the source evidence.");
}

/** Caller enforces owner access. These services never create financial payments. */
export async function saveBankAccountSnapshot(input:{key:string;label:string;cutoffDate:string;openingBalance:string;verifiedBalance:string;asOfDate:string;balanceEvidence:string;openingEvidence:string;notes?:string|null;actorLabel:string;expectedUpdatedAt:string|null},db:Db=getDb()){
  const key=requiredAdText(input.key,"account key",100),cutoffDate=adDate(input.cutoffDate),asOfDate=adDate(input.asOfDate);
  if(asOfDate<cutoffDate)throw Error("Statement date must follow the opening date.");
  const values={label:requiredAdText(input.label,"account label",200),verifiedBalance:signedBankAmount(input.verifiedBalance),asOfDate,balanceEvidence:requiredAdText(input.balanceEvidence,"balance evidence",4000),notes:input.notes?.trim()||null,updatedBy:requiredAdText(input.actorLabel,"actor")};
  if(input.expectedUpdatedAt===null){
    const result=await db.insert(bankReconciliationAccounts).values({key,...values,cutoffDate,openingBalance:signedBankAmount(input.openingBalance),openingEvidence:requiredAdText(input.openingEvidence,"opening evidence",4000)}).onConflictDoNothing().returning();
    if(result.length!==1)throw Error("Bank snapshot already exists. Read its version before updating.");
    return result[0];
  }
  const [old]=await db.select().from(bankReconciliationAccounts).where(eq(bankReconciliationAccounts.key,key));
  if(!old || old.cutoffDate!==cutoffDate || old.openingBalance!==signedBankAmount(input.openingBalance)||old.openingEvidence!==input.openingEvidence.trim())throw Error("Preserve the original opening balance and cutoff; corrections need a separate reviewed account baseline.");
  const result=await db.update(bankReconciliationAccounts).set({...values,updatedAt:sql`greatest(date_trunc('milliseconds',clock_timestamp()),${bankReconciliationAccounts.updatedAt}+interval '1 millisecond')`}).where(and(eq(bankReconciliationAccounts.key,key),sql`${bankReconciliationAccounts.updatedAt}=${input.expectedUpdatedAt}::timestamptz`)).returning();
  if(result.length!==1)throw Error("Bank snapshot changed. Refresh before saving.");
  return result[0];
}
export async function importBankTransactionRows(input:{accountKey:string;rows:BankTransactionInput[];sourceFilename:string;sourceHash:string},db:Db=getDb()){
  const rows=normalizeBankTransactions(input.accountKey,input.rows);
  const sourceFilename=requiredAdText(input.sourceFilename,"source filename",500),sourceHash=requiredAdText(input.sourceHash,"source hash",64);
  if(!/^[a-f0-9]{64}$/.test(sourceHash))throw Error("Supply the source file SHA-256.");
  // One atomic statement. Conflicting bank-reference money/date hits the identity trigger.
  const inserted=await db.insert(bankTransactions).values(rows.map(r=>({...r,accountKey:input.accountKey,sourceFilename,sourceHash}))).onConflictDoUpdate({
    target:[bankTransactions.accountKey,bankTransactions.fingerprint],
    set:{bookedDate:sql`excluded.booked_date`,amount:sql`excluded.amount`,bankReference:sql`excluded.bank_reference`},
    setWhere:sql`(${bankTransactions.bookedDate},${bankTransactions.amount},${bankTransactions.bankReference}) IS DISTINCT FROM (excluded.booked_date,excluded.amount,excluded.bank_reference)`,
  }).returning({id:bankTransactions.id,fingerprint:bankTransactions.fingerprint}).catch(bankWriteError);
  return {processed:rows.length,inserted:inserted.length,unchanged:rows.length-inserted.length,rows:inserted,warnings:rows.some(r=>!r.bankReference)?["Rows without bank IDs use date, description and amount. Identical legitimate transactions require distinct bank references; Balance cells are not trusted."]:[]};
}
export async function reviewBankTransaction(input:{id:string;status:BankReviewStatus;category:BankCategory;notes:string|null;evidence:string|null;expectedUpdatedAt:string;actorLabel:string},db:Db=getDb()){
  if(!BANK_REVIEW_STATUSES.includes(input.status)||!BANK_CATEGORIES.includes(input.category))throw Error("Invalid transaction review.");
  const notes=input.notes?.trim()||null,evidence=input.evidence?.trim()||null;
  if(input.status==="explained"&&(!notes||!evidence))throw Error("Explaining a transaction requires notes and evidence.");
  if((notes?.length??0)>4000||(evidence?.length??0)>4000)throw Error("Review text is too long.");
  const [old]=await db.select().from(bankTransactions).where(eq(bankTransactions.id,input.id));
  if(!old)throw Error("Bank transaction no longer exists.");
  if(input.category==="personal_repaid"&&bankCents(old.amount)>=BigInt(0))throw Error("Explain the original personal debit; do not invent a repayment credit.");
  if(["funding_received","interest"].includes(input.category)&&bankCents(old.amount)<BigInt(0))throw Error("Received funds and interest must be bank credits.");
  const result=await db.update(bankTransactions).set({reviewStatus:input.status,category:input.category,reviewNotes:notes,reviewEvidence:evidence,reviewedBy:requiredAdText(input.actorLabel,"actor"),updatedAt:sql`greatest(date_trunc('milliseconds',clock_timestamp()),${bankTransactions.updatedAt}+interval '1 millisecond')`}).where(and(eq(bankTransactions.id,input.id),sql`${bankTransactions.updatedAt}=${input.expectedUpdatedAt}::timestamptz`)).returning().catch(bankWriteError);
  if(result.length!==1)throw Error("Bank review changed. Refresh before saving.");
  return result[0];
}
export async function saveBankPaymentMatch(input:{bankTransactionId:string;paymentId:string;amount:string;status:BankMatchStatus;evidence:string;notes?:string|null;expectedUpdatedAt:string|null;actorLabel:string},db:Db=getDb()){
  if(input.status!=="candidate"&&input.status!=="confirmed")throw Error("Choose candidate or confirmed.");
  const values={allocatedAmount:parseAmount(input.amount,true),status:input.status,evidence:requiredAdText(input.evidence,"match evidence",4000),notes:input.notes?.trim()||null,updatedBy:requiredAdText(input.actorLabel,"actor")};
  const identity=and(eq(bankPaymentMatches.bankTransactionId,input.bankTransactionId),eq(bankPaymentMatches.paymentId,input.paymentId));
  if(input.expectedUpdatedAt===null){
    const result=await db.insert(bankPaymentMatches).values({bankTransactionId:input.bankTransactionId,paymentId:input.paymentId,...values}).onConflictDoNothing().returning().catch(bankWriteError);
    if(result.length!==1)throw Error("This link already exists. Refresh before changing it.");
    return result[0];
  }
  const result=await db.update(bankPaymentMatches).set({...values,updatedAt:sql`greatest(date_trunc('milliseconds',clock_timestamp()),${bankPaymentMatches.updatedAt}+interval '1 millisecond')`}).where(and(identity,sql`${bankPaymentMatches.updatedAt}=${input.expectedUpdatedAt}::timestamptz`)).returning().catch(bankWriteError);
  if(result.length!==1)throw Error("Payment link changed. Refresh before saving.");
  return result[0];
}
export async function removeBankPaymentMatch(input:{bankTransactionId:string;paymentId:string;expectedUpdatedAt:string},db:Db=getDb()){
  const removed=await db.delete(bankPaymentMatches).where(and(eq(bankPaymentMatches.bankTransactionId,input.bankTransactionId),eq(bankPaymentMatches.paymentId,input.paymentId),sql`${bankPaymentMatches.updatedAt}=${input.expectedUpdatedAt}::timestamptz`)).returning({id:bankPaymentMatches.paymentId});
  if(removed.length!==1)throw Error("Payment link changed. Refresh before removing it.");
}
export async function getBankReconciliationData(accountKey?:string,db:Db=getDb()):Promise<BankReconciliationData>{
  const accounts=await db.select().from(bankReconciliationAccounts).orderBy(asc(bankReconciliationAccounts.label));
  const account=accounts.find(a=>a.key===accountKey)??accounts[0];
  if(!account)return {accounts:[],account:null,totals:null,transactions:[],payments:[],agreedPosition:null};
  const bounds=and(eq(bankTransactions.accountKey,account.key),gte(bankTransactions.bookedDate,account.cutoffDate),lte(bankTransactions.bookedDate,account.asOfDate));
  const [transactions,links,paymentRows,baseline]=await Promise.all([
    db.select().from(bankTransactions).where(bounds).orderBy(asc(bankTransactions.bookedDate),asc(bankTransactions.id)),
    db.select({transactionId:bankPaymentMatches.bankTransactionId,paymentId:bankPaymentMatches.paymentId,amount:bankPaymentMatches.allocatedAmount,status:bankPaymentMatches.status,evidence:bankPaymentMatches.evidence,notes:bankPaymentMatches.notes,updatedAt:bankPaymentMatches.updatedAt,personLabel:commitments.personLabel,project:projects.name,paymentAmount:payments.amount}).from(bankPaymentMatches).innerJoin(bankTransactions,eq(bankTransactions.id,bankPaymentMatches.bankTransactionId)).innerJoin(payments,eq(payments.id,bankPaymentMatches.paymentId)).innerJoin(commitments,eq(commitments.id,payments.commitmentId)).innerJoin(projects,eq(projects.id,commitments.projectId)).where(bounds),
    db.select({id:payments.id,personLabel:commitments.personLabel,project:projects.name,amount:payments.amount,paidAt:payments.paidAt,method:payments.method}).from(payments).innerJoin(commitments,eq(commitments.id,payments.commitmentId)).innerJoin(projects,eq(projects.id,commitments.projectId)).where(and(eq(payments.status,"Recorded"),eq(commitments.currency,"USD"),sql`(${payments.paidAt} AT TIME ZONE 'America/Indianapolis')::date>=${account.cutoffDate}`,sql`(${payments.paidAt} AT TIME ZONE 'America/Indianapolis')::date<=${account.asOfDate}`)).orderBy(asc(payments.paidAt),asc(payments.id)),
    db.select({agreedPosition:financeReconciliationBaselines.agreedPosition}).from(financeReconciliationBaselines).where(eq(financeReconciliationBaselines.key,"coffee-gmg")).limit(1),
  ]);
  let credits=BigInt(0),debits=BigInt(0),received=BigInt(0),interest=BigInt(0),personal=BigInt(0),unmatched=BigInt(0);
  const reviewed:BankTransaction[]=transactions.map(t=>{
    const amount=bankCents(t.amount);if(amount>BigInt(0))credits+=amount;else debits-=amount;
    if(t.category==="funding_received"&&amount>BigInt(0))received+=amount;
    if(t.category==="interest"&&amount>BigInt(0))interest+=amount;
    const matches=links.filter(m=>m.transactionId===t.id).map(m=>({...m,status:m.status as BankMatchStatus,updatedAt:m.updatedAt.toISOString()}));
    const confirmed=matches.filter(m=>m.status==="confirmed").reduce((n,m)=>n+bankCents(m.amount),BigInt(0));
    const remainder=amount<BigInt(0)?-amount-confirmed:BigInt(0);
    if(t.category==="personal_repaid"&&t.reviewStatus==="explained"&&amount<BigInt(0))personal-=amount;
    if(amount<BigInt(0)&&t.reviewStatus!=="explained")unmatched+=remainder;
    const matchStatus=t.reviewStatus==="needs_review"?"needs_review":amount<BigInt(0)&&remainder===BigInt(0)?"matched":confirmed>BigInt(0)?"partial":matches.length?"candidate":t.reviewStatus==="explained"?"explained":"unreviewed";
    return {...t,reviewStatus:t.reviewStatus as BankReviewStatus,category:t.category as BankCategory,updatedAt:t.updatedAt.toISOString(),matches,confirmedAmount:bankDecimal(confirmed),unmatchedAmount:bankDecimal(remainder),matchStatus};
  });
  const recorded=paymentRows.reduce((n,p)=>n+bankCents(p.amount),BigInt(0)),calculated=bankCents(account.openingBalance)+credits-debits,estimate=bankCents(account.openingBalance)+credits-recorded,verified=bankCents(account.verifiedBalance);
  return {accounts:accounts.map(a=>({key:a.key,label:a.label})),account,transactions:reviewed,payments:paymentRows.map(p=>({...p,paidAt:p.paidAt.toISOString()})),agreedPosition:baseline[0]?.agreedPosition??null,totals:{credits:bankDecimal(credits),debits:bankDecimal(debits),receivedFunding:bankDecimal(received),interest:bankDecimal(interest),calculatedBalance:bankDecimal(calculated),statementDifference:bankDecimal(calculated-verified),recordedPayments:bankDecimal(recorded),recordedPaymentEstimate:bankDecimal(estimate),recordsVsStatement:bankDecimal(estimate-verified),personalExplainedDebits:bankDecimal(personal),afterPersonalExplanations:bankDecimal(estimate-personal-verified),unmatchedDebitAmount:bankDecimal(unmatched),candidateRows:reviewed.filter(t=>t.matches.some(m=>m.status==="candidate")||t.matchStatus==="partial").length,unreviewedRows:reviewed.filter(t=>t.matchStatus==="unreviewed"||t.matchStatus==="needs_review").length,matchedRows:reviewed.filter(t=>t.matchStatus==="matched").length}};
}
