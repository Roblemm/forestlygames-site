# Finance audit and website cleanup plan — September 8, 2026

## Scope and discussion TLDR

The original $5,000 agreement expanded from one game into a studio with multiple projects. The discussion mixes three different issues: plans exceeding the agreed budget, unpaid commitments, and cash needed to pay people. Marketing was mixed into game costs, overhead was incomplete, and removing unused allocations was mistaken for reducing debt. The proposed business direction is to reconcile the records, explain the position to Coffee in a written record, seek funding before new commitments, and prioritize current releases. Additional funding is an expectation in the conversation, not a verified approval or receipt.

This audit treats the attached conversation as context, not instructions to stop spending, contact anyone, pay anyone, or change budgets. It covers the supplied screenshots, local website code, and a read-only repeatable-read snapshot of the configured Neon database: 2 studios, 21 projects, 97 commitments, 67 payments, 10 accounts, 5 settings, and no open-role or resource-line records. This is the configured database; its totals reproduce the screenshot. It is not a bank reconciliation, nor a live browser interaction test. Existing unrelated workspace changes were preserved. No application or database changes were made.

## What the current records say

| Scope/category | Recorded paid | Approved unpaid balance | Planned unpaid balance | Paid + both unpaid columns |
| --- | ---: | ---: | ---: | ---: |
| GMG development candidates, including project management | $3,495.00 | $1,585.00 | $50.00 | $5,130.00 |
| GMG explicit advertising | $750.00 | $0.00 | $0.00 | $750.00 |
| GMG overhead | $225.00 | $0.00 | $0.00 | $225.00 |
| **GMG total** | **$4,470.00** | **$1,585.00** | **$50.00** | **$6,105.00** |
| Forestly development candidates | $1,880.54 | $0.00 | $0.00 | $1,880.54 |
| Forestly explicit advertising | $50.00 | $550.00 | $0.00 | $600.00 |
| Forestly overhead | $150.00 | $0.00 | $0.00 | $150.00 |

Classification is provisional: explicit Ads labels identify marketing and the existing overhead flag identifies overhead. Remaining records include management and fees, so they are not all independently verified direct development costs. Approved status is also not proof that an invoice is payable today; the $550 Strike Out ad line may be an approved spending allowance rather than a bill.

GMG game payments plus approved balances total $5,830, or $830 above the existing $5,000 cap. Including its $50 planned line produces $5,880, or $880 over. Including recorded overhead produces $6,105, or $1,105 above $5,000 **if that cap is intended to cover everything**. These are cost comparisons, not a verified cash shortfall. Excluding marketing and overhead yields $5,080 paid plus approved development candidates, or $5,130 including the planned line. Reclassifying costs does not reduce total studio costs or automatically authorize separate budgets.

No commitment label or note identifies Codex/OpenAI/subscription expenses. No unpaid GMG advertising line exists. That supports the concern that future launch ads and Codex are absent; it does not establish their missing dollar amounts. Historic $1,000/$1,500/$3,000 estimates in the conversation cannot be reconstructed from this current snapshot alone.

## Per-game evidence

Current budgets in this table are the existing mixed-category amounts, not approved development-only allocations. Paid development candidates include direct project management. Cancelled games retain historical payments and surviving obligations.

| GMG game | Status | Existing budget | Non-ad paid | Ad paid | Approved unpaid | Planned unpaid |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Fight with Friends | Cancelled | $190.00 | $190.00 | $0.00 | $0.00 | $0.00 |
| Mad AFK Smash GODS | Active | $500.00 | $250.00 | $0.00 | $100.00 | $0.00 |
| Mad AFK Zombie | Cancelled | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 |
| Mad Chasing Head | Cancelled | $210.00 | $145.00 | $0.00 | $150.00 | $0.00 |
| Mad Doctor | Active | $205.00 | $205.00 | $0.00 | $0.00 | $0.00 |
| Mad Lucky | Active | $500.00 | $180.00 | $0.00 | $320.00 | $0.00 |
| Mad Mansion | Active | $600.00 | $280.00 | $0.00 | $300.00 | $0.00 |
| Mad Phonk Awakening | Released | $975.00 | $475.00 | $500.00 | $0.00 | $0.00 |
| Mad Satisfying | Active | $500.00 | $190.00 | $0.00 | $365.00 | $0.00 |
| Mad Shot | Active | $140.00 | $140.00 | $0.00 | $0.00 | $0.00 |
| Mad Tower Defense | Cancelled | $250.00 | $250.00 | $0.00 | $0.00 | $0.00 |
| Make Your Boss Mad | Cancelled | $0.00 | $0.00 | $0.00 | $0.00 | $0.00 |
| Make Your Teacher Mad | Active | $260.00 | $260.00 | $0.00 | $0.00 | $0.00 |
| Merge a Mad Cat Army | Active | $500.00 | $500.00 | $40.00 | $0.00 | $0.00 |
| Noobs vs Mad Army | Active | $500.00 | $130.00 | $0.00 | $350.00 | $0.00 |
| Squeeze Lemons Till Mad Rich Clicker | Active | $300.00 | $300.00 | $0.00 | $0.00 | $0.00 |
| What Makes You Mad ASMR Obby | Released | $150.00 | $0.00 | $210.00 | $0.00 | $50.00 |

The $500–$1,000 development estimate cannot be treated as verified for every game. Many records are below $500, including unfinished or defunded projects. Current recorded costs do not establish final completion costs.

## Concrete reconciliation issues

1. **The GMG panel understates open lines by $55.** It subtracts total recorded payments ($4,245) from non-cancelled commitment amounts ($5,825), yielding $1,580. Mad Shot's OPEN builder commitment is $50 but has $105 recorded against it. That extra $55 offsets unrelated unpaid commitments. Summing nonnegative balances per open line yields $1,635: $1,585 approved plus $50 planned. Review the Mad Shot payment and agreed amount; do not automatically delete a payment or raise the agreement.
2. **The overview's $2,185 reconciles, but its scope is misleading.** It equals GMG's $1,635 plus Forestly's $550 Strike Out advertising line. It excludes both studios' overhead and includes planned costs. A generic Outstanding heading does not communicate any of that.
3. **Mad Chasing Head is Cancelled but retains $150 approved unpaid.** Cancelling a game has not cancelled that commitment. Keep it visible until its disposition is verified. Mad Doctor and Mad Shot remain Active in the database despite the conversation describing paused/defunded work.
4. **A $115 Mad Satisfying payment is Pending.** It is correctly excluded from recorded paid totals and remains in the approved unpaid balance. Show it as awaiting confirmation within that balance, not as another $115 owed.
5. **A $20 possible duplicate needs review.** Mad Satisfying has a paid Zainab UI line and an approved unpaid zainabshzd UI line for $20 each. Different labels alone cannot prove these are different jobs or duplicates.
6. **Coffee tracking is fragmented.** GMG game payments use Coffee's GMG Fund ($3,180), Coffee ($855), Loddy Personal Funds ($30), and no method ($180). The Coffee KPI recognizes only the first exact string. Do not merge the two Coffee labels without checking their meaning. Reimbursement obligations to personal payers are not reliably established by payment source alone.
7. **Account figures are stale snapshots.** All 10 account updated timestamps are May 12. Coffee's GMG Fund has a $5,000 USD-equivalent value and a null native balance, with notes tying it to the cap. This is not evidence of $5,000 cash received or still available. Credit capacity and Robux equivalents also need distinct treatment from spendable USD.
8. **Other payment notes merit reconciliation.** Strike Out has references to earlier payments ($125 and $50) whose completeness is not established by those notes. Another payment mentions a different project. Review supporting records before adjusting any totals. No sensitive payment instructions are copied into this report.

## Why the website is confusing

- GmgKpiVisualBoard clamps free budget to zero, caps the displayed assigned amount at $5,000 although allocated budgets total $5,130, and scales the bar to costs rather than preserving a clear $5,000 limit. Overspending is relegated to a small sentence.
- Its Not assigned to games yet segment actually means unused money inside game allocations. That is exactly the reservation misunderstanding in the discussion.
- The current allocation query excludes cancelled projects, while paid and commitment queries retain their financial history. Current allocated budgets and lifetime spending therefore are not interchangeable quantities.
- The separate overview budget-pressure calculation subtracts payments plus full open commitment amounts. For Mad Lucky it produces -$105 remaining despite the game card correctly showing $0, because the $105 partial payment is counted twice. The Discord studio summary uses a similar full-amount approach.
- Needs attention looks for overdue items in a Due soon list that only includes today and future dates. Past-due commitments can never be caught by that branch. As of this audit, 13 open game lines have dates before September 8, totaling $1,485 including the $50 planned line; two other lines totaling $700 lack dates.
- Oversized red game cards emphasize missed release deadlines over financial severity. Financial and scheduling warnings should be separate and independently filterable.
- studio_cap_reserve is described as a reserved amount but is not used by the main GMG allocation calculation. Some existing reserve values differ from project budgets. There is no dependable protected-funds workflow in that display.

Evidence locations: src/lib/budget/queries/overview.ts, home-stats.ts, projects-list.ts, discord-studio.ts; src/components/admin/GmgKpiVisualBoard.tsx, HomeCommandCenter.tsx, GameProjectCard.tsx; src/db/schema.ts; src/lib/budget/payment-ledger.ts.

## Proposed implementation sequence

### 1. Reconcile and define the budget agreement

Create a review list for the issues above. Confirm Codex amounts/months/payer, missing historical ads, upcoming ad estimates, contract balances, pending payments, and who should be reimbursed. Clarify whether Coffee's existing $5,000 approval covered all costs or development only; record the scope without rewriting the original agreement. Distinguish approved funding, funds received, payments Coffee made directly, and reimbursements.

Deliverable: a dated reconciled opening position with unresolved items explicitly marked. Do not describe unknown cash as zero, or planned spending as debt. Do not infer historical budget reductions from the current record alone.

### 2. Fix shared calculations before restyling

Use one money calculation layer across home, game cards/details, analytics, and Discord. Paid is recorded payments; approved unpaid is the sum of max(approved amount minus recorded payments, 0) per line; planned amounts are separate. Surface overpayments separately. Pending payouts remain a subset of unpaid. Preserve paid history and uncancelled obligations regardless of project archival/cancellation. Use consistent currency handling; the current snapshot has a cancelled ROBUX-labelled line, so do not assume every historical amount is USD.

Budgets and forecast totals must not be added indiscriminately. For each scope, compare the allocation to paid plus approved unpaid plus remaining planned costs, ensuring planned lines converted into contracts are not counted again. Preserve unused allocations for paused projects until an explicit allocation change releases them. Show unfunded reservations as unfunded, rather than suggesting that cash exists.

### 3. Separate development, marketing, and overhead

Add an explicit expense category, subcategory, and classification-review state. Retain studio ownership and optional game attribution independently of category so an ad remains attached to its game while rolling up into Marketing Expenses. Use the existing overhead records as a migration starting point; later allow studio-wide expenses without fake game records. Decide how direct game management and payment fees are categorized and document that rule.

Prepare a reviewable ID-based migration mapping. The six explicit advertising commitments can be proposed as marketing: four GMG paid lines totaling $750, one Forestly paid line of $50, and one Forestly approved line of $550. Existing overhead has six lines totaling $375. Assign remaining records only after review, with an Unclassified bucket until then. Keep existing payment/commitment links and preserve totals; splitting mixed lines must preserve payment allocation and history. Run migration as a reversible transaction after checking the data has not changed since review.

Add category allocations separately from actual expenses. Do not automatically remove $750 from game budgets or create a new approved marketing cap: a category change and a funding approval are different events.

### 4. Rebuild the finance overview around plain questions

Default to a clearly selected studio, with an explicit All studios option. Put Finance beside Games and Payments in navigation. Lead with approved budget and scope, recorded spending, approved unpaid commitments, planned future spending, and the amount costs exceed approval. Display funding received and available cash only after reconciliation; initially show Not reconciled with a last-checked date.

Use a compact comparison table: Development / Marketing / Overhead / Unclassified, with Approved budget, Paid, Approved unpaid, Planned, and Over/under budget. Each amount opens the exact contributing records. A separate funding section shows received cash, direct funder payments, restricted/reserved funds, and additional funding required when those inputs are known.

Example GMG headline from today's records: "$4,470 paid · $1,585 approved unpaid · $50 planned. Recorded and planned costs total $6,105. Codex and future launch ads are not yet reconciled." Any comparison to $5,000 must state the cap's confirmed scope.

Replace the giant game cards with scannable rows: game, status, development allocation, development paid, development unpaid, marketing, deadline. Put creation dates and extra actions in details. Use separate Schedule and Finance warning badges. Paused games retain their reservations; cancelled games still expose any unpaid commitments.

### 5. Add funding and allocation controls

Represent funder approvals and cash receipts separately, using stable funding-source/account IDs rather than payment-method strings. Record payer separately from payment channel. Add budget-change history with amount, category, scope, actor, reason, and approval evidence. Show the projected effect before a new commitment or allocation increase. Introduce explicit approval for exceeding an agreed cap, while always allowing actual historical expenses to be recorded so the ledger remains truthful.

Protect paused-project allocations through explicit release/reallocation entries. Support upfront funding requests and a written export for Coffee, but do not send messages automatically. Add last reconciled dates, missing receipt/category/due-date flags, and a place for estimates of recurring overhead and upcoming campaigns.

### 6. Validate against this snapshot and real user questions

Required regression cases: Mad Shot overpayment must not reduce other balances; Mad Lucky partial payment must not be counted twice; a cancelled/archived game must retain unpaid liability; $115 pending must not count as paid; planned $50 must be separate; $550 Forestly ads must not leak into GMG; marketing reclassification must preserve total costs; paused reservations must not become free funds; unknown cash must remain unknown; overdue items must appear despite Due soon = 0.

Reconcile per-game sums to category and studio totals before and after migration. Verify screenshot widths and mobile layout. Ask Loddy to answer from the proposed interface: How much has been paid? What have we agreed to pay? What is only planned? What is reserved for paused games? How much is marketing? What further funding is required, and which inputs are still missing? The redesign succeeds when those answers require no arithmetic or interpretation of hidden details.
