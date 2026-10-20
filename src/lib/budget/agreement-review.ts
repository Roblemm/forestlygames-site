import {cents} from './money';
/** A saved review flag cannot create agreement work for a settled commitment. */
export function needsAgreementReview(row:{agreementNeedsReview?:boolean;status:string;amount:string|number;paid:string|number}){
 const settled=row.status==='PAID'||row.status==='CANCELLED'||(cents(row.paid)>0&&cents(row.paid)>=cents(row.amount));
 return Boolean(row.agreementNeedsReview)&&!settled;
}
