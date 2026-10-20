-- Bank evidence and links only. This migration never inserts financial payments.
CREATE TABLE IF NOT EXISTS bank_reconciliation_accounts (
 key text PRIMARY KEY, label text NOT NULL, currency text NOT NULL DEFAULT 'USD' CHECK(currency='USD'),
 cutoff_date date NOT NULL, opening_balance numeric(14,2) NOT NULL,
 verified_balance numeric(14,2) NOT NULL, as_of_date date NOT NULL,
 balance_evidence text NOT NULL, opening_evidence text NOT NULL, notes text,
 updated_by text NOT NULL, updated_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds',clock_timestamp()),
 CHECK(as_of_date>=cutoff_date)
);
CREATE TABLE IF NOT EXISTS bank_transactions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 account_key text NOT NULL REFERENCES bank_reconciliation_accounts(key) ON DELETE RESTRICT,
 fingerprint text NOT NULL, booked_date date NOT NULL, description text NOT NULL,
 amount numeric(14,2) NOT NULL CHECK(amount<>0), bank_reference text,
 source_filename text NOT NULL, source_hash text NOT NULL,
 review_status text NOT NULL DEFAULT 'unreviewed' CHECK(review_status IN ('unreviewed','explained','needs_review')),
 category text NOT NULL DEFAULT 'unclassified' CHECK(category IN ('unclassified','funding_received','interest','expense','personal_repaid','transfer')),
 review_notes text, review_evidence text, reviewed_by text,
 imported_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds',clock_timestamp()),
 UNIQUE(account_key,fingerprint)
);
CREATE INDEX IF NOT EXISTS bank_transactions_account_date ON bank_transactions(account_key,booked_date);
CREATE TABLE IF NOT EXISTS bank_payment_matches (
 bank_transaction_id uuid NOT NULL REFERENCES bank_transactions(id) ON DELETE RESTRICT,
 payment_id uuid NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
 allocated_amount numeric(14,2) NOT NULL CHECK(allocated_amount>0),
 status text NOT NULL CHECK(status IN ('candidate','confirmed')), evidence text NOT NULL,
 notes text, updated_by text NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT date_trunc('milliseconds',clock_timestamp()),
 PRIMARY KEY(bank_transaction_id,payment_id)
);
CREATE OR REPLACE FUNCTION preserve_bank_account_baseline() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF ROW(NEW.key,NEW.currency,NEW.cutoff_date,NEW.opening_balance,NEW.opening_evidence)
 IS DISTINCT FROM ROW(OLD.key,OLD.currency,OLD.cutoff_date,OLD.opening_balance,OLD.opening_evidence) THEN
  RAISE EXCEPTION 'Preserve the original bank opening baseline; review corrections separately';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS bank_account_baseline ON bank_reconciliation_accounts;
CREATE TRIGGER bank_account_baseline BEFORE UPDATE ON bank_reconciliation_accounts FOR EACH ROW EXECUTE FUNCTION preserve_bank_account_baseline();
CREATE OR REPLACE FUNCTION preserve_bank_transaction_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('forestly-bank-match-allocation'));
 IF TG_OP='UPDATE' AND ROW(NEW.account_key,NEW.fingerprint,NEW.booked_date,NEW.amount,NEW.bank_reference)
 IS DISTINCT FROM ROW(OLD.account_key,OLD.fingerprint,OLD.booked_date,OLD.amount,OLD.bank_reference) THEN
  RAISE EXCEPTION 'Imported bank money and identity are immutable; review a correction separately';
 END IF;
 IF NEW.review_status='explained' AND (nullif(trim(NEW.review_notes),'') IS NULL OR nullif(trim(NEW.review_evidence),'') IS NULL) THEN
  RAISE EXCEPTION 'An explained bank transaction needs notes and evidence';
 END IF;
 IF NEW.category='personal_repaid' AND NEW.amount>=0 THEN RAISE EXCEPTION 'Personal repayment explanation belongs to the original debit, not an invented credit'; END IF;
 IF NEW.category IN ('funding_received','interest') AND NEW.amount<0 THEN RAISE EXCEPTION 'Received funds and interest must be bank credits'; END IF;
 IF NEW.category='personal_repaid' AND NEW.review_status='explained' AND EXISTS(SELECT 1 FROM bank_payment_matches WHERE bank_transaction_id=NEW.id AND status='confirmed') THEN
  RAISE EXCEPTION 'A settled personal debit cannot also count as a recorded business payment';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS bank_transaction_identity ON bank_transactions;
CREATE TRIGGER bank_transaction_identity BEFORE INSERT OR UPDATE ON bank_transactions FOR EACH ROW EXECUTE FUNCTION preserve_bank_transaction_identity();
CREATE OR REPLACE FUNCTION guard_bank_payment_match() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE debit numeric; bank_category text; bank_review text; paid numeric; paid_currency text; paid_status text; linked_bank numeric; linked_payment numeric;
BEGIN
 -- Low-volume owner reconciliation: serialize allocation checks across requests.
 PERFORM pg_advisory_xact_lock(hashtext('forestly-bank-match-allocation'));
 IF TG_OP='UPDATE' AND ROW(NEW.bank_transaction_id,NEW.payment_id) IS DISTINCT FROM ROW(OLD.bank_transaction_id,OLD.payment_id) THEN
  RAISE EXCEPTION 'Payment link identity is immutable; remove and recreate a different link';
 END IF;
 SELECT amount,category,review_status INTO debit,bank_category,bank_review FROM bank_transactions WHERE id=NEW.bank_transaction_id;
 SELECT p.amount,c.currency,p.status INTO paid,paid_currency,paid_status FROM payments p JOIN commitments c ON c.id=p.commitment_id WHERE p.id=NEW.payment_id;
 IF debit IS NULL OR debit>=0 THEN RAISE EXCEPTION 'Only a bank debit can match an outgoing payment'; END IF;
 IF paid IS NULL OR paid_currency<>'USD' OR paid_status<>'Recorded' THEN RAISE EXCEPTION 'Match an existing recorded USD payment'; END IF;
 IF NEW.allocated_amount>abs(debit) OR NEW.allocated_amount>paid THEN RAISE EXCEPTION 'Allocation exceeds bank debit or recorded payment'; END IF;
 IF NEW.status='confirmed' THEN
  IF bank_category='personal_repaid' AND bank_review='explained' THEN RAISE EXCEPTION 'A settled personal debit cannot also count as a recorded business payment'; END IF;
  IF nullif(trim(NEW.evidence),'') IS NULL THEN RAISE EXCEPTION 'Confirming a bank match requires evidence'; END IF;
  SELECT coalesce(sum(allocated_amount),0) INTO linked_bank FROM bank_payment_matches WHERE bank_transaction_id=NEW.bank_transaction_id AND status='confirmed' AND payment_id<>NEW.payment_id;
  SELECT coalesce(sum(allocated_amount),0) INTO linked_payment FROM bank_payment_matches WHERE payment_id=NEW.payment_id AND status='confirmed' AND bank_transaction_id<>NEW.bank_transaction_id;
  IF linked_bank+NEW.allocated_amount>abs(debit) OR linked_payment+NEW.allocated_amount>paid THEN RAISE EXCEPTION 'Confirmed allocations would count bank cash or a payment twice'; END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS bank_payment_match_guard ON bank_payment_matches;
CREATE TRIGGER bank_payment_match_guard BEFORE INSERT OR UPDATE ON bank_payment_matches FOR EACH ROW EXECUTE FUNCTION guard_bank_payment_match();
