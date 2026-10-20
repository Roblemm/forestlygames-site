import assert from "node:assert/strict";
import { after, test } from "node:test";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { checkMigrationLedger, parseImportArgs, privatePath, validateBankReviewContext } from "./import-advertising-reconciliation";

const temporary = mkdtempSync(join(tmpdir(), "advertising-cli-test-"));
after(() => {
  const resolved = realpathSync(temporary);
  assert.equal(dirname(resolved), realpathSync(tmpdir()));
  assert(basename(resolved).startsWith("advertising-cli-test-"));
  rmSync(resolved, { recursive: true, force: true });
});

test("CLI defaults to offline validation and requires explicit write/migration/receipt flags", () => {
  const safe = parseImportArgs(["--annual", "annual.json", "--reset", "reset.json"]);
  assert.equal(safe.apply, false);
  assert.equal(safe.migrate, false);
  assert.throws(() => parseImportArgs(["--annual", "a", "--reset", "r", "--apply"]), /receipt/);
  assert.throws(() => parseImportArgs(["--annual", "a", "--reset", "r", "--migrate"]), /explicit --apply/);
  assert.throws(() => parseImportArgs(["--annual", "a", "--reset", "r", "--force"]), /Unknown argument/);
  assert.throws(() => parseImportArgs(["--annual", "a", "--reset", "r", "--acknowledge-legacy-journal-gap", "0001_anything"]), /Only/);
});

test("private evidence and receipts cannot be placed inside the repository", () => {
  const outside = join(temporary, "input.json");
  writeFileSync(outside, "{}");
  assert.equal(privatePath(outside), outside);
  assert.equal(privatePath(join(temporary, "receipt.json"), process.cwd(), true), join(temporary, "receipt.json"));
  assert.throws(() => privatePath("package.json"), /outside the repository/);
  assert.throws(() => privatePath("receipt.json", process.cwd(), true), /outside the repository/);
});

test("journal checks reject unrelated gaps, mismatches and newer migrations without adopting missing history", () => {
  const local = Array.from({length: 30}, (_, i) => ({tag: i === 15 ? "0015_onboarding_system" : i === 29 ? "0029_advertising_reconciliation" : String(i).padStart(4, "0") + "_test", when: i + 1, hash: "hash" + i, sql: "SELECT 1"}));
  const recorded = local.slice(0, 29).map(m => ({hash: m.hash, created_at: m.when}));
  assert.equal(checkMigrationLedger(local, recorded), false);
  const gap = recorded.filter(r => r.created_at !== 16);
  assert.throws(() => checkMigrationLedger(local, gap), /0015_onboarding_system/);
  assert.equal(checkMigrationLedger(local, gap, "0015_onboarding_system"), false);
  assert.throws(() => checkMigrationLedger(local, gap.filter(r => r.created_at !== 10), "0015_onboarding_system"), /0009_test/);
  assert.throws(() => checkMigrationLedger(local, [{...recorded[0],hash:"tampered"}, ...recorded.slice(1)]), /differs/);
  assert.throws(() => checkMigrationLedger(local, [...recorded,{hash:"newer",created_at:99}]), /newer migrations/);
  assert.equal(checkMigrationLedger(local, [...recorded,{hash:"hash29",created_at:30}]), true);
  assert.equal(gap.length, 28); // missing receipt remains missing
});

test("0027 copied 0028 receipt needs explicit acknowledgement and only accepts the reviewed hashes and timestamp", () => {
  const copiedHash = "9c943f5662245badf6990df793f9a3feeed37863ab5c85d29a8b063a38838bd4";
  const local = Array.from({length: 30}, (_, i) => ({tag: i === 27 ? "0027_onboarding_payment_currency" : i === 28 ? "0028_owner_payment_initiations_compat" : i === 29 ? "0029_advertising_reconciliation" : String(i).padStart(4, "0") + "_test", when: i === 27 ? 1789779600000 : i + 1, hash: i === 27 ? "5ee7b9aa43dcf101e3067c4b6da0881654ae4202f266cc5a926e9d3a05cd920e" : i === 28 ? copiedHash : "hash" + i, sql:"SELECT 1"}));
  const receipts = local.slice(0,29).map(m => ({created_at:m.when,hash:m.tag.startsWith("0027_") ? copiedHash : m.hash}));
  assert.throws(() => checkMigrationLedger(local,receipts), /0027/);
  assert.equal(checkMigrationLedger(local,receipts,undefined,true), false);
  const wrong = receipts.map(r => r.created_at === 1789779600000 ? {...r,hash:"arbitrary mismatch"} : r);
  assert.throws(() => checkMigrationLedger(local,wrong,undefined,true), /0027/);
  const changedLocal = local.map(m => m.tag.startsWith("0028_") ? {...m,hash:"different 0028"} : m);
  assert.throws(() => checkMigrationLedger(changedLocal,receipts,undefined,true), /0027/);
  assert.equal(receipts.find(r => r.created_at === 1789779600000)?.hash, copiedHash);
  assert.equal(parseImportArgs(["--annual","a","--reset","r","--acknowledge-legacy-hash-copy-0027"]).acknowledgeHashCopy0027,true);
});

function bankFixture() {
  const rows = Array.from({length:11}, (_, i) => ({id: "payment-" + i, currency:"USD", status:"Recorded", amount: i === 0 ? "1475.00" : "1.00", autoActualPaidUpdate:false, scopeEvidenceClassification:"WORK_PHASE_UNVERIFIED",scopeEvidenceNote:"Date alone does not establish work phase."}));
  return {effectiveCutoff:{date:"2026-09-21"},bank:{sourceCSV:"transactions.csv",postCutoffWebsiteUSDPaymentRows:rows,candidates:[{websitePaymentIds:rows.map(r=>r.id),autoPaymentUpdate:false,bankDebitUSD:"1485.00",bankDate:"2026-10-13",bankDescription:"Transfer candidate",confidence:"unverified_amount_only",notes:"Do not mark exact match without receipt."}]}};
}
test("bank review context keeps every match unconfirmed and rejects automatic settlement or mismatched amounts", () => {
  const source = bankFixture();
  const context = validateBankReviewContext(source);
  assert.equal(context.length, 11);
  assert(context.every(r => r.evidence.startsWith("Candidate match — unconfirmed.") && r.notes.includes("unverified_amount_only") && r.notes.includes("WORK_PHASE_UNVERIFIED")));
  source.bank.candidates[0].autoPaymentUpdate = true;
  assert.throws(() => validateBankReviewContext(source), /separate human review/);
  source.bank.candidates[0].autoPaymentUpdate = false;
  source.bank.candidates[0].bankDebitUSD = "1484.00";
  assert.throws(() => validateBankReviewContext(source), /differs from bank debit/);
});
