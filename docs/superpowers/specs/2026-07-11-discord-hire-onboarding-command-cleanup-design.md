# Discord Hire And Onboarding Command Cleanup Design

Date: 2026-07-11

## Goal

Clean up the Discord hire and onboarding flows so operators stop working through ambiguous prompts and confusing panels.

The current problems are:

- commitment labels overload person and position into one field
- budget items and real hires look too similar in prompts and panels
- `/hire` goes straight into creation instead of first checking whether an open budget item should be filled
- onboarding has a similar mismatch between open budget items and new commitments
- review state exists in data, but the command flows and panels do not surface it clearly enough

## Decision Summary

The design will use a type-first flow with explicit structure:

- separate `Person` from `Position`
- add an early choice between `Person hire` and `Budget item`
- for `/hire`, show open budget items first only when they exist
- for onboarding, mirror the same open-budget-item-first behavior
- default new commitments to `Needs review`
- allow the operator to turn review off during creation
- make panels show type, review state, and whether a commitment fills an open budget item

## Scope

In scope:

- Discord `/hire` wizard
- onboarding agreement-start flow
- Discord project and commitment panels
- Discord create and edit modals for commitments where needed
- commitment label composition and display helpers used by Discord

Out of scope:

- database schema changes, unless implementation later proves they are truly required
- application review bot changes
- a broader redesign of all budget bot commands

## Current State

Today the Discord flow stores and renders commitment identity through `personLabel`, then parses it back out with `parseCommitmentPersonSlot`.

That works for some cases, but it breaks down when:

- the entry is a real person with a role
- the entry is a budget-only item like ads or marketing
- the entry is tied to a pre-planned open budget item
- the operator needs to know whether the agreement still needs review

The result is that command prompts and panels are not trustworthy enough for fast operator decisions.

## Proposed UX

### 1. Shared Mental Model

Every commitment shown in Discord should have a visible type:

- `Person hire`
- `Budget item`

Every commitment shown in Discord should also clearly expose:

- `Person`
- `Position`
- `Review`
- `Open budget item`

The display rules are:

- `Person hire` shows both `Person` and `Position`
- `Budget item` shows a budget item label as the primary identity and may omit `Person`
- `Review` shows `Needs review` or `Review done`
- `Open budget item` shows whether this filled an existing line

### 2. `/hire` Flow

The new `/hire` flow is:

1. Pick studio
2. Pick project
3. If open budget items exist for the project:
   show a picker of open budget items plus `Add new commitment`
4. If no open budget items exist:
   skip the picker
5. Ask what is being created:
   - `Person hire`
   - `Budget item`
6. Show the matching form
7. Default `Needs review` on, with an operator toggle to turn it off

#### `/hire` open budget item picker

This screen should appear only when open budget items exist.

It should:

- list open budget items first
- make it obvious that picking one means filling or updating that line
- include `Add new commitment` as the last option

#### `/hire` person-hire form

Fields:

- `Person`
- `Position`
- amount
- due date
- notes
- review toggle, default on

#### `/hire` budget-item form

Fields:

- `Budget item`
- optional `Position` only if implementation finds it useful for consistency
- amount
- due date
- notes
- review toggle, default on

The form should not force a fake person name for budget-only items.

### 3. Onboarding Flow

Onboarding should mirror the same logic where terms are being created:

1. Start onboarding
2. Pick project
3. When agreement setup begins, if open budget items exist:
   show the open budget item picker first
4. Otherwise skip that picker
5. Continue into the agreement terms flow
6. Default `Needs review` on for new commitments, with operator override

For onboarding, the normal case will usually be `Person hire`, but the underlying budget-item selection behavior should still be aligned with `/hire`.

This keeps the two flows consistent and prevents one-off logic from drifting.

#### `/begin-agreement` thread naming

When `/begin-agreement` starts or refreshes an agreement flow, the agreement thread should be renamed to match:

- the name of the person being onboarded
- plus the role / position being onboarded for

The thread name should update once the role is known, not stay as a generic placeholder.

The naming goal is fast human scanning in Discord:

- managers should be able to tell who the agreement belongs to
- managers should be able to tell what role it is for

If implementation needs a fallback before role entry is complete, it may use the person name first and then rename again after terms are submitted, but the final state must include both person and role.

### 4. Panel Changes

#### Project panel

Current project panels summarize money correctly, but the commitment rows are too flattened.

Each commitment row or card should expose:

- primary title: person name or budget item name
- `Type`
- `Position`
- amount state
- review state
- whether it filled an open budget item

If the commitment is a budget item, the panel should not present it as though it were a person.

#### Commitment panel

The commitment detail panel should show explicit fields:

- `Type`
- `Person`
- `Position`
- `Project`
- `Due`
- `Review`
- `Open budget item`
- `Notes`

The quick-action buttons can stay, but the panel needs clearer status context before the operator presses them.

### 5. Display Rules

The current parser/composer helpers should move toward a clearer display contract:

- no panel should rely only on a combined `personLabel` string for meaning
- Discord views should derive structured display data before rendering
- when a value is intentionally blank, the panel should say `_Not set_` instead of guessing

This means implementation should centralize a formatter that can answer:

- what is the type
- what is the primary display label
- what is the person value
- what is the position value
- is this a budget item

## Data And Behavior Rules

### Review default

For new commitments created through Discord:

- default `agreementNeedsReview` to `true`
- expose a toggle so the operator can turn it off before submit

### Open budget item semantics

If the operator selects an open budget item:

- the flow should behave as filling or updating that planned line, not creating an unrelated duplicate by accident
- the final panel should show that relationship clearly

### Budget items

Budget items are first-class entries, not malformed person entries.

That means:

- they need their own flow branch
- they need their own panel labeling
- the system should not require a fake person name just to save them

## Implementation Strategy

Keep this focused and incremental:

1. Add or adapt a structured commitment display helper for Discord
2. Update `/hire` flow branching
3. Update onboarding open-budget-item branching
4. Update creation forms to separate `Person` and `Position`
5. Surface review and open-budget-item context in panels
6. Add regression tests around the new branching and display rules

## Testing Requirements

Implementation should cover:

- `/hire` skips the open-item picker when none exist
- `/hire` shows the open-item picker when items exist
- `/hire` supports both `Person hire` and `Budget item`
- onboarding mirrors the same open-item behavior
- `/begin-agreement` renames the thread to person plus role
- review defaults to `Needs review`
- operator can disable review
- panels render separate `Person` and `Position`
- budget items render without pretending to be people

## Risks

- existing code assumes `personLabel` is enough for all render cases
- budget-item semantics may already be embedded in admin-only helpers in ways Discord does not reuse
- filling open budget items may need careful handling to avoid duplicate commitments

## Recommendation

Proceed with the type-first design.

It fixes the ambiguity at the source, aligns `/hire` and onboarding, and gives the panels enough structure to be accurate for both real hires and budget-only commitments.
