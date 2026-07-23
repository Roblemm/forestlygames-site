# ForestlyGames Discord Command Reference

This is a current-state inventory of the Discord command surfaces in this repo as of July 11, 2026. It is meant for an organization and cleanup pass, so it focuses on:

- Command name and current registered description
- What the first response looks like
- Buttons, dropdowns, modals, and page flow
- Notes on where the UI feels noisy, repetitive, or hard to follow

## Scope

This repo currently exposes three Discord command groups:

1. Budget / studio ops bot
2. Onboarding bot flow inside the same interactions route
3. Application review bot

## Shared Budget Bot Navigation

Many budget views reuse the same navigation rows.

Primary nav row:

- `Home`
- `View`
- `Budget`
- `Pending`

Secondary nav row:

- `Due 7d`
- `Reviews`

These rows appear on the panel and most read-only budget views, which means a lot of screens have 5 to 10 buttons before command-specific actions are even shown.

---

## Budget / Studio Ops Bot

### `/pay`

Description: Guided wizard: pick studio -> project -> commitment -> method, then record a payment

Entry embed example:

```text
Title: 💰 Pay · Pick a studio
Prompt: Choose the studio whose commitment you'll pay.
State:
- Studio: Not chosen
- Project: Not chosen
- Commitment: Not chosen
- Method: Not chosen
```

Controls:

- Dropdown: studio picker
- Buttons: `Cancel`

Pages / flow:

1. Pick studio
2. Pick project
3. Pick commitment
4. Pick payment method
5. Modal: amount, optional reference, optional notes

Buttons across flow:

- `Back`
- `Cancel`
- Final method step uses a dropdown and opens a modal

Cleanup note:

- Strong wizard structure, but it is long for a common action and every step consumes a full embed.

### `/hire`

Description: Guided wizard: pick studio -> project -> currency, then create a USD or Robux commitment

Entry embed example:

```text
Title: 🪶 Hire · Pick a studio
Prompt: Choose the studio that will own this commitment.
State:
- Studio: Not chosen
- Project: Not chosen
- Currency: Not chosen
```

Controls:

- Dropdown: studio picker
- Buttons: `Cancel`

Pages / flow:

1. Pick studio
2. Pick project
3. Pick currency
4. Modal: person/slot, amount, due date, notes

Buttons across flow:

- `Back`
- `Cancel`

Cleanup note:

- Similar to `/pay`, but the state box is useful and likely worth keeping.

### `/commitments`

Description: List commitments and their status in a Discord-friendly view

Options:

- `status`
- `search`

Embed example:

```text
Title: Commitments
Description: Stacked view · page X of Y
Fields:
- Showing
- Open
- Needs review
- Pending

Second embed:
Title: Rows
Description: stacked commitment cards
```

Controls:

- Dropdown: `Open a commitment...`
- Buttons: `Previous`, `Next`
- Shared nav rows

Pages:

- Paginated, 6 commitments per page

Cleanup note:

- Useful list, but the shared nav rows make the screen button-heavy.

### `/commitment`

Description: Open a commitment panel from a searchable picker

Options:

- `search`

Behavior:

- If one result matches, it opens that commitment immediately
- If multiple results match, it shows a picker

Picker example:

```text
Title: Open commitment
Description: Pick the commitment to use.
```

Controls:

- Dropdown: commitment picker
- Button: shared `Commitments` nav path

Pages:

- No page buttons in the picker itself

### `/status`

Description: Quickly change a commitment status or review flag

Options:

- `search`
- `set`

Behavior:

- With no `set`, this behaves like `/commitment`
- With one match, it applies the action immediately
- With many matches, it shows a commitment picker for that action

Picker example:

```text
Title: Set approved / Set planned / Set cancelled / Mark needs review / Mark review done
Description: Pick the commitment to use.
```

Controls:

- Dropdown: action-specific commitment picker

### `/pending`

Description: List pending payments or mark a commitment payment as pending

Options:

- `search`
- `amount`
- `method`

No-search embed example:

```text
Title: Pending payments
Fields:
- Pending
- Total

Second embed:
Title: Queue
Description: stacked pending entries
```

Controls:

- Shared nav rows only on queue view

Pages:

- No page buttons

Search behavior:

- Works like a quick action against a chosen commitment

### `/paid`

Description: Record a commitment payment quickly

Options:

- `search`
- `amount`
- `method`
- `reference`

Behavior:

- No dedicated list page
- Runs a quick action against a searched commitment
- If multiple matches exist, it falls back to a picker

Cleanup note:

- Functional, but the difference between `/pay` and `/paid` is easy to miss for casual users.

### `/project`

Description: Create a new project quickly

Options:

- `name`
- `studio`
- `budget`

Embed example:

```text
Title: Project created
Description: <project name> is ready for commitments.
Fields:
- Studio
- Budget
```

Buttons:

- `Open project`
- `Project list`

Pages:

- One confirmation state

### `/view`

Description: Open a project budget panel with commitment add and edit actions

First page example:

```text
Title: Project view
Description: Pick a project to open its budget panel. Page X of Y.
Fields:
- Projects
- Order
- Updated
```

Controls:

- Dropdown: project picker
- Buttons: `Previous`, `Next`
- Shared primary nav row

Pages / flow:

1. Project picker pages, 25 projects per page
2. Selected project panel

Project panel example:

```text
Title: <project name>
Description: <studio> - <status> - updated now
Fields:
- Budget
- Paid
- Still owed
- Pending
- Budget left
- Deadline

Second embed:
Title: Commitments
Description: stacked commitment rows
```

Project panel buttons:

- `Add commitment`
- `Edit commitment`
- `Pay`
- `Back`

Follow-up views:

- `Edit commitment` opens a picker, then a modal
- `Add commitment` opens a modal
- `Pay` jumps into the payment wizard at the commitment-selection step

### `/budget`

Description: Browse project budgets in the same order as the admin Games page

Embed example:

```text
Title: Project budgets
Description: Admin Games order · page X of Y
Fields:
- Budgeted
- Paid
- Open
- Pending

Second embed:
Title: Projects
Description: ANSI table of project, status, budget, left, pending
```

Buttons:

- `Previous`
- `Next`
- `Open project panel`
- Shared nav rows

Pages:

- Paginated, 8 projects per page

Cleanup note:

- Good summary screen, but `Open project panel` always kicks back to page 1 of the project picker instead of preserving context.

### `/resources`

Description: Summarize liquid resources and payment accounts

Embed example:

```text
Title: 💎 Money & accounts
Fields:
- Other Money
- Accounts
- Total

Additional embeds:
- Other Money
- Accounts
```

Buttons:

- Shared nav rows only

Pages:

- Single screen

### `/reviews`

Description: List commitments with agreements needing review

Embed example:

```text
Title: Agreement Review Queue
Fields:
- Pending
- Projects
- Status

Second embed:
Title: Queue
Description: visible review queue entries
```

Controls:

- Dropdown: `Open a commitment to review...`
- Shared nav rows

Pages:

- No explicit pagination

Follow-up panel:

- Opens the commitment panel in review mode with extra back buttons:
  - `Back to reviews`
  - `Commitments`

### `/onboard`

Description: Start onboarding a new hire with a guided project picker

Options:

- `person`

First embed example:

```text
Title: Choose a project for <person>
Description: Only active projects are shown here.
Fields:
- Projects
- Page
```

Controls:

- Dropdown: active project picker
- Buttons: `Previous`, `Next` when needed

Follow-up panel example:

```text
Title: Onboarding · <person>
Description: <project> · <role if known>
Body:
1. Agreement
2. Channel access
3. Thread access
4. Roblox rank reminder
```

Buttons:

- `Refresh`

Pages / flow:

1. Person selected via slash command
2. Project picker pages
3. Persistent onboarding panel in manager log channel

Cleanup note:

- Clear process panel, but almost all guidance is packed into one embed field list.

### `/begin-agreement`

Description: Run inside a freshly created agreement thread to start terms for a hire

Options:

- `person`

First embed example:

```text
Title: Agreement · <person>
Description: Added the hire to this thread. Before terms begin, the hire confirms they can receive payment through PayPal, Wise, or crypto via Solana. Then pick the budget line this hire fills and enter the terms.
```

Controls:

- Dropdown: open-role budget line picker plus `New budget line`

Modal after picker:

```text
Title: Agreement terms
Fields:
- Role
- Payment (USD)
- Deadline (YYYY-MM-DD)
- Details / scope
```

Sign-off message example:

```text
Title: 🤝 Agreement — needs three sign-offs
Description: <project> · review the terms, then press your button below.
Fields:
- Role
- Payment
- Payout method: Hire must be able to receive payment through PayPal, Wise, or crypto via Solana.
- Deadline
- Details (optional)
- Sign-off
```

Buttons on sign-off message:

- `I agree (Hire)`
- `Approve (Manager)`
- `Approve (Owner)`

Final state:

- Buttons disappear
- Title becomes `Agreement finalized`
- Rules embed is posted after finalization

### `/add-here`

Description: Add a member to the project thread this command is run in

Options:

- `person`

Embed example:

```text
Title: Added
Description: @person now has access to this thread.
```

Buttons:

- None

Pages:

- One confirmation state

### `/remove-here`

Description: Remove a member from the project thread this command is run in

Options:

- `person`

Embed example:

```text
Title: Removed
Description: @person no longer has access to this thread.
```

Buttons:

- None

Pages:

- One confirmation state

### `/ops link_project`

Description: Link a database project to Discord channels or access roles

Result example:

```text
Title: Project mapping saved
Description: Saved the Discord mapping for <project>.
```

Buttons:

- None

### `/ops resync`

Description: Log a request for the local worker to resync on startup

Result example:

```text
Title: Resync queued for local worker
Description: Start or restart the local worker to perform catch-up.
```

Buttons:

- None

### `/ops settings`

Description: Show ops bot routing and worker settings

Result example:

```text
Title: Ops settings
Fields:
- Development Logs Channel
- Persisted Setting
```

Buttons:

- None

### `/ops decisions`

Description: Show AI-extracted decisions from ops channels

Result example:

```text
Title: 🧭 Decisions · last Nd
Description: <count> decisions · optional project filter
Field:
- Extracted Decisions
```

Buttons:

- None

### `/ops blockers`

Description: Show AI-extracted blockers from ops channels

Result example:

```text
Title: 🚧 Blockers · last Nd
Description: <count> blockers · optional project filter
Field:
- Extracted Blockers
```

Buttons:

- None

### `/ops summary`

Description: Ops extraction summary — decisions, blockers, action items across projects

Result shape:

- Plain text first
- Additional embeds only if the narrative is long

Buttons:

- None

Cleanup note:

- This one breaks the usual embed pattern, which is fine, but it makes the command set feel inconsistent.

### `/ops extract`

Description: Show last AI extraction sync state per linked channel

Result example:

```text
Title: 🔄 Channel Sync State
Fields:
- Channels
- Errors
- State
```

Buttons:

- None

### `/ops threads`

Description: Show last known thread join count from the worker startup

Result example:

```text
Title: 🧵 Thread Status
Fields:
- Threads Joined
- Channels Synced
- Messages Imported
```

Buttons:

- None

### `/ops autosync`

Description: AI-match unlinked projects to Discord channels by name — confirm each one

Embed example:

```text
Title: 🔗 Autosync · X of Y
Description: Link <project> to Discord?
Fields:
- Channel
- Category
- Confidence
- Remaining
```

Buttons:

- `Confirm` when a match exists
- `Skip`
- `Done`

Pages:

- One candidate per page
- Final page becomes `Autosync complete`

Cleanup note:

- One of the cleaner interaction patterns in the bot.

---

## Application Review Bot

### `/panel`

Description: Show application review buttons for this thread

Embed example:

```text
Title: Application Review
Description: Use these buttons inside an applicant thread to update its thread name.
Fields:
- Tier
- Rating
- Accept
- Decline
```

Buttons:

- `Tier 1`
- `Tier 2`
- `Tier 3`
- `Rename`
- `Accept`
- `1` through `10`
- `Queue`
- `Decline`

Pages:

- Single panel

Cleanup note:

- Powerful, but visually dense: 17 buttons on one panel.

### `/rename`

Description: Rename this application thread

Options:

- `role`

Result example:

```text
Public message:
Renamed this thread as `<new-name>`.
Used by @reviewer.
```

Buttons:

- None

### `/rn`

Description: Short alias for /rename

Behavior:

- Same as `/rename`

### `/accept`

Description: Mark this application thread as accepted

Result example:

```text
Public message:
Accepted and renamed this thread as `<new-name>`.
Used by @reviewer.
```

Buttons:

- None

### `/decline`

Description: Send the decline message and rename this thread without closing it

Options:

- `role`

Result example:

```text
Public message:
Declined and renamed this thread as `<new-name>`. The thread was left open.
Used by @reviewer.
```

Buttons:

- None

### `/queue`

Description: Mark this application thread as queued with a folder icon

Result example:

```text
Public message:
Queued and renamed this thread as `<new-name>`.
Used by @reviewer.
```

Buttons:

- None

### `/rate`

Description: Rate this applicant from 1 to 10

Options:

- `score`

Result example:

- Ephemeral confirmation text with the updated thread name

Buttons:

- None

### `/tier`

Description: Set this applicant tier

Options:

- `tier`

Result example:

- Ephemeral confirmation text with the updated thread name

Buttons:

- None

### `/review`

Description: Set both tier and rating for this applicant

Options:

- `tier`
- `score`

Result example:

- Ephemeral confirmation text with the updated thread name

Buttons:

- None

### `/join_threads`

Description: Join application threads in the configured channel

Options:

- `include_archived`

Result example:

```text
Joined application threads in <#channel>.
Scope: active or active and archived
Scanned: N
Joined: N
Failed: N
```

### `/add_to_open_threads`

Description: Add a user to all open application threads

Options:

- `user`

Result example:

```text
Added @user to open application threads in <#channel>.
Scanned: N
Added: N
Failed: N
```

### `/remove_from_threads`

Description: Remove a user from application threads

Options:

- `user`
- `include_archived`

Result example:

```text
Removed @user from application threads in <#channel>.
Scope: active or active and archived
Scanned: N
Removed: N
Failed: N
```

---

## Cross-Cutting UI Notes

These are the biggest organization issues visible from the current command set.

### 1. Too many buttons on too many screens

- The budget bot often stacks command-specific controls on top of two global nav rows.
- The application panel is especially crowded.

### 2. Similar commands overlap

- `/pay` and `/paid` overlap
- `/commitment`, `/commitments`, and `/status` overlap
- `/view` and `/budget` both start with project-oriented browsing

### 3. Mixed response styles

- Some commands return polished embeds
- Some return plain text
- Some return one embed plus tables
- Some switch between public and ephemeral responses

### 4. Paging patterns are inconsistent

- `/view` uses 25-item pages
- `/budget` uses 8-item pages
- `/commitments` uses 6-item pages
- `/reviews`, `/pending`, and `/resources` do not page even when lists can grow

### 5. Several “example” views are really admin data dumps

- `/resources`
- `/ops decisions`
- `/ops blockers`
- `/ops extract`
- `/ops threads`

These are useful, but not especially friendly as embeds.

---

## Suggested Cleanup Pass Order

If we want to make the biggest impact quickly, this order should pay off fastest:

1. Simplify the budget bot navigation rows so every screen does not carry the full nav stack.
2. Merge or better differentiate `/pay` vs `/paid`, and `/commitment` vs `/commitments` vs `/status`.
3. Redesign the application review panel to reduce button count and make tier/rating actions feel grouped.
4. Normalize list views so paging and summaries behave consistently.
5. Replace the more “raw” ops embeds with tighter summaries and optional detail drill-downs.

---

## Source Files

- `src/server/discord/register-commands.ts`
- `src/app/api/discord/interactions/route.ts`
- `src/server/discord/onboarding.ts`
- `src/server/discord/application-bot.ts`
- `src/app/api/discord/applications/interactions/route.ts`
