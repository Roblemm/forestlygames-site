import assert from "node:assert/strict";
import {after,beforeEach,test} from "node:test";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {drizzle} from "drizzle-orm/pglite";
import type {Db} from "@/db";
import {bankCents,bankDecimal,normalizeBankTransactions,signedBankAmount} from "./bank-reconciliation";
import {getBankReconciliationData,importBankTransactionRows,reviewBankTransaction,saveBankAccountSnapshot,saveBankPaymentMatch} from "./queries/bank-reconciliation";
const pg=new PGlite(),db=drizzle(pg) as unknown as Db;
const p1="d4b83e16-c38b-4e8a-8e59-65b377c3f1a7",p2="c5528b94-1f5d-4d84-ba07-0a00bceaaf59",p3="82986872-d8bb-4ab8-9448-d4c1bc1afbeb";
const hash="a".repeat(64);
const row=(amount="-125.00",description="SAMPLE TRANSFER",bankReference:string|null=null)=>({bookedDate:"2026-10-03",description,amount,bankReference});
const imported=(rows=[row()])=>importBankTransactionRows({accountKey:"demo-bank",rows,sourceFilename:"statement.csv",sourceHash:hash},db);
const accountInput={key:"demo-bank",label:"Sample business account",cutoffDate:"2026-09-21",openingBalance:"2.18",verifiedBalance:"1172.07",asOfDate:"2026-10-20",balanceEvidence:"Owner confirmed Sample account balance; CSV net agrees",openingEvidence:"Demo opening balance; statement balance ignored",actorLabel:"Test owner",expectedUpdatedAt:null};
beforeEach(async()=>{
 await pg.exec(`DROP SCHEMA public CASCADE;CREATE SCHEMA public;
 CREATE TABLE projects(id uuid PRIMARY KEY,name text);CREATE TABLE commitments(id uuid PRIMARY KEY,project_id uuid,person_label text,currency text);
 CREATE TABLE payments(id uuid PRIMARY KEY,commitment_id uuid,amount numeric(14,2),status text,method text,paid_at timestamptz);
 CREATE TABLE finance_reconciliation_baselines(key text PRIMARY KEY,agreed_position text);
 INSERT INTO projects VALUES('44330c18-606d-42c4-9622-741a21215bb0','Sample Project');
 INSERT INTO commitments VALUES('2f67c808-1a0c-4e7c-803f-fb758fdbf6a2','44330c18-606d-42c4-9622-741a21215bb0','Sample Vendor','USD');
 INSERT INTO payments VALUES('${p1}','2f67c808-1a0c-4e7c-803f-fb758fdbf6a2',100,'Recorded','DemoTransfer','2026-10-01T12:00:00Z'),('${p2}','2f67c808-1a0c-4e7c-803f-fb758fdbf6a2',25,'Recorded','DemoTransfer','2026-10-01T12:01:00Z'),('${p3}','2f67c808-1a0c-4e7c-803f-fb758fdbf6a2',90,'Pending','DemoTransfer','2026-10-01T12:02:00Z');
 INSERT INTO finance_reconciliation_baselines VALUES('demo-ledger','Preserve1590; nozero reset');
 `);
 await pg.exec(readFileSync("drizzle/0031_bank_reconciliation.sql","utf8"));
 await saveBankAccountSnapshot(accountInput,db);
});
after(()=>pg.close());
test("bank identity ignores filenames and Balance values; ambiguous identical rows are rejected",async()=>{
 assert.equal(signedBankAmount("-100.0"),"-100.00");
 assert.equal(bankDecimal(bankCents("-8.99")+bankCents("-22.99")),"-31.98");
 assert.equal(normalizeBankTransactions("demo-bank",[row()])[0].fingerprint,normalizeBankTransactions("demo-bank",[row("-125","  paypal   *sane  ")])[0].fingerprint);
 assert.throws(()=>normalizeBankTransactions("demo-bank",[row(),row()]),/Ambiguous duplicate/);
 for(const amount of ["NaN","-1.001","0","1e2","--1"])assert.throws(()=>normalizeBankTransactions("demo-bank",[row(amount)]));
 assert.throws(()=>normalizeBankTransactions("demo-bank",[{...row(),bookedDate:"2026-02-30"}]));
 await assert.rejects(imported([row(),row()]),/Ambiguous duplicate/);
 assert.equal((await pg.query<{n:number}>("SELECT count(*)::int AS n FROM bank_transactions")).rows[0].n,0);
});
test("reimport is idempotent and conflicting referenced money aborts the entire batch",async()=>{
 assert.equal((await imported([row("-125","Sample Vendor","bank-1")])).inserted,1);
 const repeated=await importBankTransactionRows({accountKey:"demo-bank",rows:[row("-125.00","Sample Vendor","bank-1")],sourceFilename:"new-export.csv",sourceHash:hash},db);
 assert.equal(repeated.inserted,0);assert.equal(repeated.unchanged,1);
 await assert.rejects(imported([row("-20","New transaction","bank-2"),row("-126","Sample Vendor","bank-1")]),/immutable/);
 assert.equal((await pg.query<{n:number}>("SELECT count(*)::int AS n FROM bank_transactions")).rows[0].n,1);
 assert.equal((await pg.query<{total:string}>("SELECT sum(amount)::text AS total FROM payments")).rows[0].total,"215.00");
});
test("one125 bank debit links100+25 existing payments; confirmed cash and payments cannot be counted twice",async()=>{
 const a=(await imported()).rows[0];
 const link=(paymentId:string,amount:string,transactionId=a.id)=>saveBankPaymentMatch({bankTransactionId:transactionId,paymentId,amount,status:"confirmed",evidence:"Checked source receipt",expectedUpdatedAt:null,actorLabel:"Owner"},db);
 await link(p1,"100");await link(p2,"25");
 let data=await getBankReconciliationData("demo-bank",db);
 assert.equal(data.transactions[0].matchStatus,"matched");assert.equal(data.transactions[0].confirmedAmount,"125.00");assert.equal(data.transactions[0].unmatchedAmount,"0.00");
 const other=(await imported([row("-100","Another debit")])).rows[0];
 await assert.rejects(link(p1,"100",other.id),/twice/);
 await assert.rejects(link(p3,"1",other.id),/recorded USD/);
 const credit=(await imported([row("100","Deposit")])).rows[0];
 await assert.rejects(link(p1,"100",credit.id),/bank debit/);
 data=await getBankReconciliationData("demo-bank",db);
 assert.equal(data.payments.length,2); // no additional financial payment created
 assert.equal(data.totals?.recordedPayments,"125.00");
});
test("candidate90 is not matched; stale match versions and unproven confirmations are rejected",async()=>{
 await pg.exec(`UPDATE payments SET status='Recorded' WHERE id='${p3}'`);
 const bank=(await imported([row("-90","Transfer to Bank of America")])).rows[0];
 const original=await saveBankPaymentMatch({bankTransactionId:bank.id,paymentId:p3,amount:"90",status:"candidate",evidence:"Amount only; DemoTransfer vsbanktransfer unverified",expectedUpdatedAt:null,actorLabel:"Owner"},db);
 let data=await getBankReconciliationData("demo-bank",db);
 assert.equal(data.transactions[0].matchStatus,"candidate");assert.equal(data.transactions[0].confirmedAmount,"0.00");assert.equal(data.transactions[0].unmatchedAmount,"90.00");
 await assert.rejects(saveBankPaymentMatch({bankTransactionId:bank.id,paymentId:p3,amount:"90",status:"confirmed",evidence:"",expectedUpdatedAt:original.updatedAt.toISOString(),actorLabel:"Owner"},db),/evidence/);
 await saveBankPaymentMatch({bankTransactionId:bank.id,paymentId:p3,amount:"90",status:"candidate",evidence:"Stillunconfirmed",expectedUpdatedAt:original.updatedAt.toISOString(),actorLabel:"Owner"},db);
 await assert.rejects(saveBankPaymentMatch({bankTransactionId:bank.id,paymentId:p3,amount:"90",status:"confirmed",evidence:"Receipt",expectedUpdatedAt:original.updatedAt.toISOString(),actorLabel:"Owner"},db),/Refresh/);
 data=await getBankReconciliationData("demo-bank",db);assert.equal(data.transactions[0].matchStatus,"candidate");
 await reviewBankTransaction({id:bank.id,status:"needs_review",category:"transfer",notes:"Receipt unavailable",evidence:"Bank versus website",expectedUpdatedAt:data.transactions[0].updatedAt,actorLabel:"Owner"},db);
 data=await getBankReconciliationData("demo-bank",db);
 assert.equal(data.transactions[0].matchStatus,"needs_review");assert.equal(data.totals?.candidateRows,1);assert.equal(data.transactions[0].confirmedAmount,"0.00");
});
test("personal charge can be explained as settled without inventing a repayment deposit",async()=>{
 const bank=(await imported([row("-31.98","Discord")])).rows[0];
 let data=await getBankReconciliationData("demo-bank",db);const t=data.transactions[0];
 await assert.rejects(reviewBankTransaction({id:bank.id,status:"explained",category:"personal_repaid",notes:"",evidence:"Owner",expectedUpdatedAt:t.updatedAt,actorLabel:"Owner"},db),/notes/);
 await reviewBankTransaction({id:bank.id,status:"explained",category:"personal_repaid",notes:"Loddy repaid per owner; repayment credit absent inexport",evidence:"Explicit ownerstatement",expectedUpdatedAt:t.updatedAt,actorLabel:"Owner"},db);
 data=await getBankReconciliationData("demo-bank",db);
 assert.equal(data.totals?.personalExplainedDebits,"31.98");assert.equal(data.totals?.credits,"0.00");assert.equal(data.totals?.debits,"31.98");assert.equal(data.transactions[0].matchStatus,"explained");
 assert.equal((await pg.query<{n:number}>("SELECT count(*)::int AS n FROM payments")).rows[0].n,3);
});
test("statement cash is computed from actual received bank money, not funding promises; opening baseline is protected",async()=>{
 await imported([row("3000","Received funding"),row("0.56","Interest"),row("-1830.67","Actual bankdebits")]);
 const data=await getBankReconciliationData("demo-bank",db);
 assert.equal(data.account?.verifiedBalance,"1172.07");assert.equal(data.totals?.calculatedBalance,"1172.07");assert.equal(data.totals?.statementDifference,"0.00");
 assert.equal(data.totals?.credits,"3000.56");assert.equal(data.totals?.debits,"1830.67");
 const current=(await pg.query<{updated_at:string}>("SELECT updated_at::text FROM bank_reconciliation_accounts")).rows[0];
 await assert.rejects(saveBankAccountSnapshot({...accountInput,openingBalance:"3002.18",expectedUpdatedAt:current.updated_at},db),/original opening/);
 await assert.rejects(pg.exec("UPDATE bank_reconciliation_accounts SET opening_balance=3002.18"),/original bank opening/);
});

test("a personal debit explanation and confirmed business payment link cannot count the same bank money twice",async()=>{
 const bank=(await imported([row("-100","Personal debit")])).rows[0];
 const current=()=>pg.query<{updated_at:string}>("SELECT updated_at::text FROM bank_transactions WHERE id=$1",[bank.id]);
 const version=(await current()).rows[0].updated_at;
 await reviewBankTransaction({id:bank.id,status:"explained",category:"personal_repaid",notes:"Owner says repayment settled",evidence:"Owner confirmation; receiving account unverified",expectedUpdatedAt:version,actorLabel:"Owner"},db);
 const link=()=>saveBankPaymentMatch({bankTransactionId:bank.id,paymentId:p1,amount:"100",status:"confirmed",evidence:"Receipt",expectedUpdatedAt:null,actorLabel:"Owner"},db);
 await assert.rejects(link(),/cannot also count/);
 await reviewBankTransaction({id:bank.id,status:"unreviewed",category:"expense",notes:null,evidence:null,expectedUpdatedAt:(await current()).rows[0].updated_at,actorLabel:"Owner"},db);
 await link();
 await assert.rejects(reviewBankTransaction({id:bank.id,status:"explained",category:"personal_repaid",notes:"Settled personal",evidence:"Owner confirmation",expectedUpdatedAt:(await current()).rows[0].updated_at,actorLabel:"Owner"},db),/cannot also count/);
 const data=await getBankReconciliationData("demo-bank",db);
 assert.equal(data.totals?.personalExplainedDebits,"0.00");
 assert.equal(data.transactions[0].matchStatus,"matched");
});
