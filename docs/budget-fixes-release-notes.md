# Budget fixes — implementation and release notes

## Implemented

- Per-agreement unpaid balances, with approved and planned costs separated in the main overview and game cards. Overpayments never offset another agreement.
- Shared remaining-balance SQL, tested against partial payments. Mad Lucky reconciles to $180 paid + $320 unpaid and $0 remaining in the overview, game list, and hiring query.
- Archived games retain financial history; cancellation no longer removes historical payments from Discord/pressure totals. Archived games cannot be selected for new hires.
- Overdue approved payments are queried independently of upcoming dates and are visible in the overview list.
- Server authorization checks run before payment writes and validate the actual parent project; commitment edit/status paths authorize the original project. Studio settings require owner access.
- Strict nonnegative budget/agreement parsing, positive payment validation, explicit write-status validation, and a guard against changing currency after payment history exists.
- Shared transactional payment writer for the website and Discord recorded-payment flows: row locking, stable request identities, stale-balance/edit detection, atomic ledger/status/activity writes, and atomic payment-initiation completion. Request receipts prevent a converted pending payment from being recorded again on retry.
- Pending payments are explicitly confirmed/edited. Updating an older recorded payment no longer deletes a separate pending payout. The website tells the user what to do when a pending payment already exists.
- Genuine excess payments remain recordable with an explanation. Recorded deletions preserve the original row in transactional activity history; no fake refund or negative payment is introduced.
- Compact game cards with separate schedule and financial information, clear “Over budget” amounts, and paid/approved/planned breakdowns. PartnerStudio expense groups display separately on desktop and mobile. Marketing grouping is explicitly based on existing Ads labels, not an unreviewed data migration.

## Validation

- 15 isolated PGlite/PostgreSQL-compatible database regression tests: malformed input, exact cents, overpayments, retries, stale submissions, actual-parent mismatch, pending conversion, pending preservation on edits, stale edits, audit failure rollback, explained bonus, database constraints, cancelled agreements, production grouped partial-payment SQL, normalized retries, and initiation failure rollback. (The final test count may grow as cases are added.)
- Existing Discord command and route tests pass alongside the new suite.
- TypeScript and production compilation checked.
- Read-only verification of updated queries against configured live records. At verification: PartnerStudio game payments $4,245; approved unpaid $1,565; planned $50; overhead paid $225. Mad Lucky remaining $0 in all three checked projections.
- Browser verification used a temporary development-only fixture composed from the actual components. Desktop and 390px mobile layouts checked; mobile has no page-width overflow and budget details expand correctly. The fixture route was removed afterward. Authenticated production payment submissions were not used for testing.

## Release order

1. Review and commit the finance changes while preserving unrelated Discord archive work already in this checkout. Dependencies now explicitly include ws for Neon transactions, PGlite for local tests, and the SDK already imported by the existing archive script.
2. Back up the target database and run the checked-in migrations through the normal migration mechanism. **0022_financial_integrity.sql must run before deploying this application code.** It adds nonnegative budget/commitment checks, positive-payment and valid-commitment-status checks, and payment_requests for retry receipts. It changes no existing monetary amounts. Existing invalid records cause migration failure rather than silent correction.
3. Deploy the application and relevant Discord runtime together. Smoke-test recording and confirming a disposable test payment only in a staging database; do not use real contractor records as test data.
4. Check that the admin overview and Discord agree for paid, open commitments and plans. Old application code can continue with the additive table/check migration, subject to the new input constraints. To roll back code, retain request receipts and audit history.

No production migration or deployment was performed in this task.

## Boundaries

This does not reconstruct missing Codex/ad expenses, establish bank balances, create new funding approvals, or automatically reclassify historical management costs. The UI says when figures are allocations rather than cash. Existing project-budget allocations and costs are preserved.

Further budgeting workflows—explicit approval of increased allocations, receipt-backed incoming funding, reimbursement accounting, full base/bonus fields, and immutable refund/reversal records—need a separate implementation. The current work fixes the audited payment and calculation failures and makes their existing financial meaning visible.

## Integrated overview (September 2026)

The real `/admin` page uses the approved redesign with database-fed categories, per-game unused allocations, and actionable excess-payment records. Overall cost includes all PartnerStudio development, marketing and overhead payments and approved unpaid agreements. Future cost adds all recorded planned amounts and unused eligible game allocations, without counting the same amount twice. These headline totals intentionally supersede the former game-only headline; legacy game-cap fields still exist for other consumers such as Discord and settings and must not be compared without matching scope.

The existing permission-filtered sidebar, sign-out and impersonation controls, overdue/upcoming payments, agreement-review list, project budget pressure, overhead breakdown, and PartnerStudio project grid remain in the admin page. Excess-payment links open the exact agreement through `?project=...&edit=...`, behind normal owner authorization. Payments review is project-filtered.

The development-only `/dev/finance` route now shares the real shell and lower-page view components with illustrative sample rows. It has no database reads. Earlier notes about a removed temporary fixture apply only to the first audit pass; this persistent preview replaces that fixture. Production still returns 404 for the preview.

Before release, apply migration 0022 as described above. No migration, commit, push, merge, or deployment was performed by this integration step. Shared schema/journal and Discord files contain other ongoing work: review selected hunks rather than staging the whole checkout.
