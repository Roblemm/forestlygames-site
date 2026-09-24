# Budget resilience audit — September 8, 2026

Read-only audit after the user-confirmed Mad Shot correction and removal of the duplicate Mad Satisfying entry. No financial records or application code changed during this audit. Previous report figures are an earlier snapshot and should not be used as the current position.

## Verdict

The database is not broadly corrupted. The application calculates some views correctly but uses incompatible formulas and insufficient protections elsewhere. Ordinary mistakes, retries, partial failures, and project lifecycle changes can create incorrect reporting. Fix the calculation and mutation layer before relying on a visual redesign.

## Live evidence

Snapshot: 21 projects, 96 commitments, 67 payments, taken September 8 at approximately 19:45 UTC from the configured database. Read using a read-only repeatable-read transaction. No bank/payment-provider reconciliation was performed.

- Zero negative stored project budgets or commitment amounts.
- Zero nonpositive payments.
- Zero commitments paid above their amount, after the Mad Shot bonus correction.
- Zero PAID commitments with insufficient recorded payments.
- Zero archived projects and zero cancelled commitments with recorded payments currently. Archive/cancellation issues below are latent risks, not observed missing money.
- One $115 Pending payment, correctly excluded from Recorded totals.
- One non-USD commitment: a cancelled ROBUX-labelled line. USD calculations need a documented canonical-unit contract before supporting more currencies.
- Current GMG paid including overhead: $4,470. Approved unpaid: $1,565. Planned unpaid: $50. Paid plus both open categories: $6,085. This is not cash required or a bank balance.
- GMG game-only open total is now $1,615. The earlier $1,580 figure is stale after corrections. The vulnerable aggregate formula remains in the code even though no current overpayment triggers it.

### What the negative displays actually represent

| Scope | Stored budget | Recorded paid | Open approved/planned | Correct remaining |
| --- | ---: | ---: | ---: | ---: |
| Merge a Mad Cat Army | $500 | $540 | $0 | -$40 |
| Mad Satisfying | $500 | $190 | $345 | -$35 |
| Mad Chasing Head (cancelled project) | $210 | $145 | $150 | -$85 |
| What Makes You Mad ASMR Obby | $150 | $210 | $50 planned | -$110 |
| GMG overhead | $0 | $225 | $0 | -$225 |
| Mad Lucky | $500 | $180 | $320 | $0 |

The first five are arithmetic consequences of recorded costs versus allocations, not negative original budgets. They should read “$40 over budget,” etc. Overhead with a zero allocation should clearly communicate that no money was allocated. Mad Lucky is different: budget-pressure overview incorrectly shows -$105. No other current project differed between the two reproduced formulas.

## Findings, prioritized

### P1 — Payment authorization happens after mutation

src/app/admin/actions/payments.ts: updatePaymentAction deletes another pending payment at line 100 and updates the payment at line 109 before checking actual project access at line 122. A logged-in restricted admin can cause a write before the later permission check fails. There is no surrounding transaction to undo it.

createPaymentAction validates a supplied projectId but never verifies the selected commitment belongs to that project. updateCommitmentAction and updateCommitmentStatusAction similarly trust supplied project IDs rather than authorizing the fetched commitment's actual original project. updateGmgCapAction in actions/settings.ts has authentication but no owner authorization, despite changing the studio-wide cap.

Fix: fetch the target, authorize its actual project and required role before any write, and separately authorize a move destination. Apply this to each server mutation, not just hidden buttons. This was established by code ordering and control-flow inspection; no unauthorized live mutation was attempted.

### P1 — Financial writes are not atomic or safely repeatable

The admin payment creation path deletes pending rows, inserts a payment, synchronizes the commitment status, then records activity in separate operations. Update similarly deletes a pending row before updating. A failed insert can lose the pending item; a later failure can report an error after the payment already exists. Retrying can insert it again. Editing an older recorded payment also deletes a separate pending payment for the same commitment even if that pending payment was unrelated to the edit.

Recorded payments have no submission idempotency key. Multiple concurrent requests can read the same unpaid amount and both record it. The database protects one Pending per commitment but does not provide equivalent retry protection for Recorded payments. Some Discord flows also clear pending rows then insert recorded payments separately; protections must be shared across channels.

Fix: transactional payment, status, and activity writes; operation-specific idempotency keys; concurrency control on the commitment; convert the identified pending record explicitly rather than indiscriminately clearing it. Preserve the ability to record a real overpayment, with a reason and separate excess amount. Do not silently cap real payments.

### P1 — An overpayment can conceal somebody else's unpaid balance

GmgKpiVisualBoard.tsx:66-68 computes unpaid as total non-cancelled commitment amounts minus total paid. The scopes also differ for cancelled/paid-only records. A $50 agreement paid $105 plus another unpaid $100 agreement yields $45 in this formula, although the other person is still owed $100. Correcting the Mad Shot agreement removes today's example, but does not fix this algorithm.

Fix: sum max(agreement minus recorded paid, 0) per eligible commitment. Track approved and planned separately. Sum excess payments independently and never subtract them from another person's balance. Retain all real payments in spending, even if an associated agreement is cancelled.

### P1 — Partial payments count twice in budget-pressure and hiring calculations

overview.ts:computeProjectPressure sums payments and full amounts of open commitments. discord-studio.ts:getHireableProjectsForStudio uses the same pattern; the studio summary exposes full amounts as detailedReserved. A partially paid agreement remains open, so its paid portion gets counted twice. Mad Lucky's $105 partial payment produces -$105 in pressure versus $0 in the project card. Not every Discord view is wrong: getDiscordProjectList computes open amounts per line correctly, though its cancelled-payment filter is inconsistent.

Fix: share a single reconciled projection for all views, including hiring eligibility. Reproduce Mad Lucky as a regression fixture.

### P1 — Archiving or cancellation changes financial history in inconsistent ways

Home totals, GMG totals, overview pressure, and spend analytics exclude archived projects. Archiving does not require resolution of outstanding commitments. The all-commitments query can still show the same archived obligations, so views disagree. Some pressure/Discord paid totals exclude payments on cancelled commitments while project cards include them. This could make actual spending vanish from some totals.

Fix: financial scope must be independent of operational visibility. Retain lifetime payments and surviving obligations in financial totals; make active-game filters explicit and separate. Cancelling a commitment may release its unpaid remainder but cannot erase a real historical payment. Pausing or cancelling a project does not establish that a contractor's agreement was cancelled.

### P2 — Invalid monetary input is accepted

Executed the actual parseMoney function extracted from src/lib/admin/action-utils.ts in an isolated JS context. It accepts -50 as -50.00, 50oops as 50.00, 1,2,3 as 123.00, and 50.999 as 51.00. This parser is used for project budgets, commitments, payments, and the GMG cap. Live database constraint inspection found no monetary nonnegativity checks on these tables. A payments status check and one-Pending uniqueness protection do exist.

Fix: strict whole-input decimal validation with explicit field-specific rules, maximum precision/range, and database checks. Budgets/agreements can be zero but should not be negative; ordinary payments must be positive. Model refunds/corrections explicitly rather than allowing negative payouts to change unrelated financial meaning. Null budget and zero budget should remain distinguishable. Test decimals at boundaries using exact cents or decimals.

### P2 — Status validation and lifecycle protections differ by entry point

Unknown payment status defaults to Recorded; unknown commitment status defaults to APPROVED. The UI helper permits payment only on APPROVED lines, while createPaymentAction rejects only CANCELLED, allowing direct requests for PLANNED or PAID lines. updatePaymentAction does not reject a cancelled parent commitment. Commitment currencies are editable even with payment history, while payments have no independent currency field.

Fix: reject unknown write statuses, centralize lifecycle checks, prevent currency reinterpretation of existing payment history, and provide an explicit correction workflow. Read-time compatibility normalization should not silently authorize write-time states.

### P2 — Overdue attention detection cannot find overdue items

HomeCommandCenter.tsx looks for dates before today within getDueSoon(14), which only returns dates from today onward. That branch can never add overdue commitments. Financial overages are also not part of that attention count.

Fix: query overdue and upcoming independently, show missing due dates, and count distinct actionable items with their category. Use one business-timezone date convention; current code mixes UTC and local comparisons.

### P2 — “Hard cap” is a display setting rather than consistent spending enforcement

Project/commitment mutations do not centrally enforce studio allocations or show a persisted approval for exceeding them. Game allocation, lifetime spending, reserve fields, and cash are separate but presented together. The GMG board clamps assigned allocations to the cap and free allocation to zero. That hides the magnitude of over-allocation in prominent values.

Fix: show the actual signed headroom and projected effect before new commitments; require the appropriate approval for additional budget. Always permit truthful recording of historical expenses even when over budget. Protect paused-project allocations until explicitly released. Do not infer received cash from the cap or stale ledger-account snapshots.

### P2 — Paid history can be edited or deleted without a durable reversal model

Admin payment edit/delete is supported and logs activity, but history/status/audit changes are not atomic. Deletion guidance for commitments suggests deleting payments first. Although project deletion guards exist and commitment deletion checks for payments, their checks are separate from delete and the underlying foreign keys cascade. A concurrent payment insert could race a deletion check.

Fix: prefer void/reversal entries for recorded financial history, require reasons, preserve original transactions, and use transaction/locking or database deletion constraints to avoid cascade loss. Keep unpaid duplicate cancellation easy. Activity records must commit with the mutation.

### P2 — Category, payer, and account modeling leaves important ambiguity

Ads are free-text commitment labels; overhead is attached to synthetic projects; no explicit bonus component exists. Payment method doubles as funder/account identity. Current account snapshots do not track incoming funding and outgoing payments as a reconciled bank ledger. This is insufficient for trustworthy “cash available” or reimbursement totals.

Fix: explicit expense categories independent of project, base/bonus breakdown without double-counting payments, stable payer/account IDs separate from channel, receipts/reimbursements, and reconciliation dates. Keep unknown expenses and funding unknown until recorded.

## Correct behavior that should be preserved

- Project cards and project workspace calculate unpaid balances per agreement and exclude Pending payments from paid totals.
- Ordinary status synchronization marks covered agreements PAID and reopens a formerly PAID agreement when recorded payments no longer cover it.
- The database has foreign keys, a payment-status check, and one-Pending-per-commitment uniqueness; pending replacement uses an upsert.
- Project/commitment delete actions attempt to preserve payment history and role-scoped access exists. The problems are inconsistent application and ordering, not total absence of protections.

## Verification and limitations

Refreshed live snapshot; scanned all stored project budgets, commitment and payment amounts, coverage/status mismatches, current overpayments, archived projects, cancelled commitments with payments, and non-USD lines. Recomputed project balances in integer cents and compared the two code formulas. Probed the actual money parser. Inspected deployed database constraints read-only and traced admin create/update/delete/status actions plus relevant Discord payment and query paths, overview, workspace, and analytics code.

Static failure/concurrency findings were not tested by disrupting production or making invalid writes. No full browser session or exhaustive external-payment reconciliation was performed. Duplicate matching by similar names is not proof; this audit does not assert that all historical duplicates are absent. No model-only scenario result is presented as an actual production event.

## Remediation order and acceptance criteria

1. Authorization before writes, atomic/idempotent payment workflow, and explicit pending conversion. Verify a denied request changes nothing; a retry records once; concurrent submissions do not silently duplicate; simulated failure leaves both payment/status/audit unchanged.
2. One exact-money projection shared by all screens and Discord. Tests must cover partial payment, bonus, genuine overpayment, cancelled/archived projects, planned costs, pending payouts, refunds, and missing budgets. An excess on A never reduces money owed to B.
3. Strict monetary/status validation and database constraints after checking existing rows. Unknown input must fail visibly rather than coerce. Preserve real historical overruns.
4. Clarify “Over budget” versus “Negative budget,” scopes, separate planned/approved states, and overdue attention. Reconcile every headline to the exact contributing entries.
5. Add category allocations, immutable correction history, bonus breakdowns, incoming funding/reimbursements, and a records-to-check queue. Pilot common mistakes before launch: double click, stale form, wrong project, editing a paid amount, cancelling after payment, archiving with money owed, and correcting a pending payout.
