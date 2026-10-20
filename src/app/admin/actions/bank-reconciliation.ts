"use server";
import {revalidatePath} from "next/cache";
import {actorLabel,requireAuth} from "@/lib/admin/action-utils";
import {assertOwner} from "@/lib/admin/permissions";
import {removeBankPaymentMatch,reviewBankTransaction,saveBankPaymentMatch} from "@/lib/budget/queries/bank-reconciliation";
import {BANK_CATEGORIES,BANK_REVIEW_STATUSES,type BankCategory,type BankReviewStatus} from "@/lib/budget/bank-reconciliation";
const value=(f:FormData,k:string)=>String(f.get(k)??"").trim();
export async function reviewBankTransactionAction(form:FormData){
  const context=await requireAuth();assertOwner(context);
  const status=value(form,"status") as BankReviewStatus,category=value(form,"category") as BankCategory;
  if(!BANK_REVIEW_STATUSES.includes(status)||!BANK_CATEGORIES.includes(category))throw Error("Choose a valid review.");
  await reviewBankTransaction({id:value(form,"transactionId"),status,category,notes:value(form,"notes")||null,evidence:value(form,"evidence")||null,expectedUpdatedAt:value(form,"expectedUpdatedAt"),actorLabel:actorLabel(context)});
  revalidatePath("/admin/reconciliation");
}
export async function saveBankPaymentMatchAction(form:FormData){
  const context=await requireAuth();assertOwner(context);
  const status=value(form,"status");
  if(status!=="candidate"&&status!=="confirmed")throw Error("Choose candidate or confirmed.");
  await saveBankPaymentMatch({bankTransactionId:value(form,"transactionId"),paymentId:value(form,"paymentId"),amount:value(form,"amount"),status,evidence:value(form,"evidence"),notes:value(form,"notes")||null,expectedUpdatedAt:value(form,"expectedUpdatedAt")||null,actorLabel:actorLabel(context)});
  revalidatePath("/admin/reconciliation");
}
export async function removeBankPaymentMatchAction(form:FormData){
  const context=await requireAuth();assertOwner(context);
  await removeBankPaymentMatch({bankTransactionId:value(form,"transactionId"),paymentId:value(form,"paymentId"),expectedUpdatedAt:value(form,"expectedUpdatedAt")});
  revalidatePath("/admin/reconciliation");
}
