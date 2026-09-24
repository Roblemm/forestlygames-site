# Forestly Project Operations Report

**Prepared for:** Crusty  
**Purpose:** Provide the evidence, operating requirements, and draft framework needed to design a scalable project operation system.  
**Evidence window:** Discord archive through 24 July 2026.  
**Scope:** Active game-development projects and the new daily-reporting process. This is an operational review, not a performance judgment on any individual.

## Executive summary

Forestly has enough activity to support a project portfolio, but the present operating system is not yet strong enough to run a batch of ten games on a 2–3 week cycle. The core issue is not effort or intent. It is that a project can be described as “on track” without an independently verified current build, a passed milestone, a stable scope, or a completed test.

The current batch shows four repeatable failure modes:

1. **Status is narrative rather than evidence.** Project updates are useful, but sometimes conflict with the direct development thread. “On track” has been used while essential integration, testing, or major features remain unfinished.
2. **There is no shared definition of a release candidate.** A developer video or a separate Roblox place can be treated as progress even when the work is not integrated into the canonical game file.
3. **Product, delivery, and release responsibilities overlap.** Program managers are asked to “oversee” projects, while project managers, developers, and leadership are all also reviewing work. This makes it unclear who must know the true state and who may approve a gate.
4. **Scope is still changing inside the production window.** New UI, economy, map, reward, and monetization decisions often arrive while a project is supposedly moving toward release. That is normal during discovery, but it is incompatible with a 2–3 week batch unless scope is deliberately cut or deferred.

The ideas below are **draft operating hypotheses**, not a prescribed reorganization. They separate delivery operations, product-quality review, project ownership, and release QA because the archive suggests those responsibilities are currently blurred. Crusty should use the evidence and options to draft, test, and recommend the actual system.

## What the archive shows

### 1. Daily reporting is a good start, but it is not yet a control system

On 19–20 July, project-specific daily-report threads and a shared reporting format were introduced. The intended structure—progress, next tasks, blockers, expected release, media, and management follow-up—is a strong foundation.

However, adoption and information quality were uneven:

- Mad Mansion and Mad Satisfying received detailed dated updates.
- Mad Army’s updates reported “On Track” for a 26 July release despite later direct-thread evidence that key work and testing remained.
- The Mad Cats daily-report thread contained only setup messages, even though the project had substantive work and review activity elsewhere.
- One update thread contained work on hexagon upgrades and an external dependency, but the project name was not recorded in the thread. That makes portfolio tracking unreliable.

**Operational implication to consider:** a reporting format alone is unlikely to be enough. A stronger version could tie each report to a verified build, a named owner, a milestone, and an agreed decision rule.

### 2. “On track” needs an objective definition

#### Mad Army example — schedule confidence

- **19 July:** project update said map implementation was done and UI integration was pending; expected release was the 26th.
- **21 July:** UI was still not integrated because the developer could not upload/publish the file. The update correctly identified a possible delay.
- **21 July, later:** the developer uploaded a separate place under the main file; UI integration had not started.
- **22 July:** direct project discussion described one implemented wave and planned work of additional waves, battles, and evolution.
- **23 July:** waves were reported implemented and battles were next; leadership also noted that no MVP test had been conducted and that a three-day release estimate was not credible.

This is not a criticism of the team’s work. It suggests that a future target-date rule should be based on completed gates, not only on the absence of a stated blocker. Under the example framework in this document, this project would have been marked **At Risk** until the canonical build, MVP test, and release checklist passed.

#### Mad Satisfying example — report/direct-thread mismatch

- **21–24 July reports:** Maps 1 and 2 were complete, Map 3 was underway, a HUD was described as complete, and a 5 August target was given.
- **Direct implementation thread, 21–24 July:** upgrade UI requirements were still being clarified; the correct UI initially did not appear to load; later the issue was identified as syncing/version state. A replacement HUD was sent on the 23rd, and on the 24th the scripter reported still working on HUD integration. A consolidated completion checklist was requested because tracking was unclear.
- **24 July report:** a missing agreement was explicitly listed as a blocker.

The correct interpretation is neither “nothing is done” nor “the game is ready.” It is **active integration with schedule risk**. The mismatch exists because the report did not distinguish between a completed design asset, an imported UI, an integrated functional UI, and an accepted device-tested UI.

#### Mad Mansion example — useful detailed reporting, but still needs gates

The 24 July update was materially stronger: Map 5 in progress, hallway scripting and script organization in progress, Dice/Rebirth UI reported complete, Daily Reward UI remaining, target 10 August. This is the type of detail the system should preserve.

One possible definition of “On Track” is that each claimed completed item is available in the canonical build and that the project has passed its next milestone—not merely that each discipline is busy.

#### Mad Cats example — closer to an actual release-readiness review

The project thread on 21–22 July included a concrete review of tutorial/UI issues, attack feedback, reward calculation, shield behavior, HUD monetization, gamepass price handling, and visual bugs. It then moved to a specific remaining list: test session, thumbnail, icon, monetization/retention polish, and minor bug cleanup.

This is closer to a useful model: a clear readiness review with a finite list. Crusty may want to evaluate making this a formal gate for every project, rather than a process that happens only when leadership personally reviews the game.

### 3. The canonical-build problem is a material risk

The archive repeatedly shows uncertainty caused by separate Roblox places, unsaved work, an unavailable upload, version/sync behavior, or work shown by video rather than in the current game file. This makes it impossible for a manager to distinguish:

- designed vs. imported;
- imported vs. functional;
- functional vs. integrated;
- integrated vs. accepted;
- accepted vs. release-ready.

One high-value control to evaluate is a **canonical game universe/place** per project, named owners with access, and evidence from that build at each milestone. Separate testing places can still be used, but should be explicitly labeled and merged before a milestone is credited.

### 4. Program-manager roles need non-overlapping accountability

The current discussion correctly identified two useful needs: operational follow-up and product feedback. The gap is that they have not been converted into separate accountabilities with deliverables.

“Everyone oversees everything” sounds safe, but creates two bad outcomes:

- People assume someone else knows the real status.
- Leadership becomes the final escalation path for scope, quality, dates, and build verification.

The role model below deliberately makes only one person responsible for each kind of decision.

## Candidate operating-model concepts

This is one starting point for Crusty to analyze and adapt. It is not a decision about titles, people, or reporting lines.

| Role | Owns | Must produce | Must not become responsible for |
|---|---|---|---|
| **Delivery Operations / Portfolio Lead** | Portfolio dashboard, staffing, contracts, access, payments, capacity, report compliance, blocker escalation | Current portfolio view; weekly capacity plan; unresolved-blocker list | Reviewing every UI/gameplay detail or silently owning each project’s design |
| **Product Quality / Gameplay Review Lead** | Product rubrics, genre templates, milestone reviews, test plans, go/no-go recommendation | Written pass/fail review at vertical slice, alpha, and release candidate | Chasing daily updates, managing every developer, or overriding the project owner without a documented issue |
| **Project Manager** | A defined project pod; scope, task sequencing, developer follow-up, integration readiness, current risk state | Daily evidence-based update; current build; milestone checklist; escalation within 24 hours | Quietly adding scope or declaring release readiness alone |
| **QA / Release Coordinator** | Test sessions, bug triage, device testing, release checklist, thumbnail/icon/store readiness | Test report, prioritized bug list, go/no-go packet | Rebuilding the game or acting as an unassigned design owner |
| **Leadership / Product Sponsor** | Greenlighting the production packet, resolving major trade-offs, final launch decision | Short approval at specified gates | Continuous rescue work inside every project |

### One possible program-manager split

If two program-manager-level roles are retained, split them by function rather than assigning both to the same general oversight work:

1. **Operations lead:** owns the truth of the portfolio’s schedule, access, contracts, staffing, and unresolved blockers. This role is the source of truth for “what is at risk and why.”
2. **Product-quality lead:** owns the truth of whether the game meets the agreed player experience and release criteria. This role is the source of truth for “is the build good enough to test/release?”

Both may read all projects. Only one owns each decision. The project manager remains accountable for getting the project through its gates.

### Capacity assumptions to test

- A working hypothesis is that a project manager can own **3–4 active production projects** in a rapid batch.
- A product-quality role may be able to review more projects if reviews happen at fixed gates rather than through continuous chat monitoring.
- Ten active projects may require 2–3 project managers plus explicit delivery-operations and QA/release capacity. If the same people cover multiple functions, the calendar should be reduced accordingly.

## Candidate baseline project artifacts

Crusty may want to make these items a production-start gate in one shared project home (Google Docs/Drive, Linear/Trello, or another single source of truth).

### A. Production packet — required before Day 1

Keep this to one or two pages:

1. **Player promise:** what is fun in the first 30 seconds and first five minutes?
2. **Core loop:** action → reward → upgrade/progression → return action.
3. **MVP scope:** exact counts for maps, weapons/units, enemies, UIs, currencies, rewards, and required systems.
4. **Reference pack:** approved visual/UI/gameplay references.
5. **Economy and monetization:** initial prices/values, planned offers, and what is deliberately deferred.
6. **Acceptance criteria:** what must be demonstrably true for the vertical slice, alpha, and release candidate.
7. **Team and access:** project manager, developers, canonical game link, source/control access, payment milestones.
8. **Out-of-scope list:** features that may not be added during this batch without replacing or cutting other work.

If a count or acceptance condition cannot be written down, the work is discovery—not a 2–3 week production commitment.

### B. Canonical build record (candidate requirement)

For a build-verification model, every project row would include:

- canonical Roblox universe/place link;
- production owner and backup owner with access;
- last verified build timestamp;
- current build version or change summary;
- a short evidence video/screenshot for every passed gate;
- explicitly labeled test places, if any.

### C. Milestone checklist (candidate requirement)

Each milestone is binary: **Pass / Fail / Not Reviewed**. “Almost done” is useful in notes but cannot pass a gate.

## Candidate 2–3 week batch timeline

Ten games in 2–3 weeks is possible only for intentionally constrained, template-based projects. It is not feasible for ten custom games that each invent their own systems, UI architecture, economy, and content pipeline.

One option is to use three or four reusable game recipes (for example, merge/tycoon, roll/simulator, and obby/combat progression). The tested framework would be reused while theme, content, pacing, and visuals are customized.

### Recommended 15-working-day production schedule

| Day | Gate | Required evidence | If it fails |
|---|---|---|---|
| Before Day 1 | Greenlight | Approved production packet, team/access/contract ready | Do not start production |
| Day 2 | Vertical slice | 2–5 minute playable loop in canonical build; first UI path; saving or mock persistence as appropriate | Cut scope or replace dependency immediately |
| Day 5 | Core-loop review | Progression/reward loop, UI shell, basic economy, first monetization hooks | Product-quality lead issues pass/fail notes; no new features added |
| Day 9 | Content complete | Required maps/content/tiers/systems implemented in canonical build | Cut nonessential scope; do not slide silently |
| Day 12 | Alpha / MVP test | Structured playtest, device check, test report, prioritized defects | Fix only release-critical defects; defer new ideas |
| Days 13–15 | Release candidate | Final checklist, store assets, analytics/monetization readiness, no critical defects | Hold release or launch with documented risk |
| Days 16–21 | Buffer and launch | Bug fixes, balancing, launch monitoring | No major redesigns |

### Candidate scope-control rule

After the Day 2 vertical slice, every change request must be classified as one of:

- **Bug fix** — required to meet existing acceptance criteria.
- **Swap** — a new item replaces an equal-sized planned item.
- **Cut/defer** — saved for the next update.

Crusty could choose to disallow a fourth category. That would prevent a “final polish” period from becoming a new production cycle.

## Suggested status definitions and escalation options

### Status labels

| Status | Definition |
|---|---|
| **Green / On Track** | Current canonical build has passed the current gate; next gate is achievable with remaining scope and time; no unowned blocker is older than 24 hours |
| **Amber / At Risk** | Gate not yet passed, estimate is uncertain, integration/test evidence is missing, or a blocker has an owner but threatens the date |
| **Red / Delayed** | A planned gate failed, scope exceeds time/capacity, a required dependency is unavailable, or critical testing has not occurred in time |
| **Blocked** | Work cannot progress without an outside decision, access, payment, asset, or replacement; owner and required resolution date must be named |

### Candidate escalation SLA

- A developer problem is acknowledged by the project manager within **12 hours**.
- A blocker is recorded with an owner and target resolution within **24 hours**.
- If unresolved after **24 hours**, it goes to Delivery Operations.
- If it changes scope, release date, payment, or team composition, it goes to the Portfolio Lead and Product Sponsor the same day.
- A release date may not remain unchanged after a failed milestone without a written recovery plan.

## Example daily reporting standard

Daily reports should take five minutes, but they must be decision-useful. They should not be essays.

```markdown
# [Project], Daily Update — [Date]

**Owner:** [PM]  
**Status:** Green / Amber / Red / Blocked  
**Current Gate:** [Vertical Slice / Core Loop / Content Complete / Alpha / RC]  
**Target Date:** [date]  
**Canonical Build:** [link]  
**Last Verified:** [person, timestamp]

## Verified today
- [Only work visible in the canonical build or attached evidence]

## Next 24–48 hours
- [Owner] — [specific deliverable]

## Risks / blockers
- [Issue] — Owner: [name] — Resolution due: [date/time] — Impact: [scope/date/quality]

## Gate evidence
- [Short video, screenshot, build note, or test result]

## Decision needed
- N/A / [one specific decision and deadline]
```

Possible rules:

- “On track” is invalid without a canonical build link and last-verified timestamp.
- A developer video is evidence of progress, not proof of integration, unless it is from the canonical build.
- “No blockers” is invalid if a required item is not integrated, a contract/access problem exists, or the gate cannot yet be tested.
- If no progress occurred, report that honestly with the recovery action. Silent absence is worse than an Amber update.

## Candidate MVP and release test standard

### Why an MVP test gate is worth considering

An MVP test should occur before final polish, not after a launch promise. Mad Army shows why: a project can have maps, assets, and implemented waves while still lacking evidence that the core game works for players.

For each test, a QA/release owner could produce a one-page result:

- build tested and date;
- players/device mix;
- first-session completion rate or observed drop-off points;
- top five confusion/bug issues;
- core-loop verdict: fun/understood/not understood;
- economy/reward verdict;
- monetization visibility/functionality;
- critical defects and owner/date;
- recommendation: continue, cut scope, hold, or release candidate.

### Example release checklist

- Core loop works from a fresh account.
- Tutorial/first-session path is understandable.
- Saving, currencies, rewards, and purchases are tested.
- UI works on target device sizes.
- Gamepasses/prices match the intended product configuration.
- No critical visual, progression, or crash/blocking defect remains.
- Thumbnail, icon, title, description, and analytics/feedback prompts are ready.
- Final build has been tested by someone other than the implementing developer.

## Candidate portfolio dashboard and scorecards

### Suggested dashboard fields

| Project | PM | Current gate | Status | Last verified build | Next gate/date | Top risk | Blocker owner | Product review | QA result |
|---|---|---|---|---|---|---|---|---|---|

This dashboard—not chat memory—is the weekly meeting source of truth.

### Metrics that matter

Track these weekly for the system, not as punishment:

1. **Gate pass rate:** projects passing each scheduled gate on time.
2. **Forecast accuracy:** projected gate date versus actual gate date.
3. **Blocker age:** average and longest unresolved blocker.
4. **Build freshness:** time since a project manager verified the canonical build.
5. **Scope churn:** additions/swaps/cuts after Day 2.
6. **Report compliance:** daily reports delivered with usable evidence.
7. **Defect escape rate:** serious issues first found after release versus during alpha.
8. **Review coverage:** percentage of projects receiving product and QA reviews at the required gates.

These metrics will make it visible whether the bottleneck is staffing, scope, quality review, tool access, or a specific dependency type.

## Two-week pilot option

### Week 1 — establish a baseline

1. Create a single dashboard and add every active project.
2. Name one project manager and one canonical build for each project.
3. Require a recovery plan for every project currently marked Green without a passed current gate.
4. Create the production-packet template, daily-update template, MVP-test template, and release checklist.
5. Audit access, agreements, and payment milestones before allowing new work to begin.
6. Reclassify current projects using the definitions above. This is a portfolio health check, not a punishment exercise.

### Week 2 — pilot the gates

1. Pilot the system on two active projects and one new project.
2. Hold 20-minute gate reviews on Days 2 and 5; record pass/fail decisions.
3. Escalate any blocker older than 24 hours.
4. Run at least one structured MVP test before a project makes a release claim.
5. Review dashboard accuracy versus direct build evidence; correct the process where it fails.

### After the pilot

Crusty can use the pilot results to decide whether, and how, to expand the process to a ten-project batch. The aim is not more reporting; it is fewer surprises and fewer leadership rescue interventions.

## Questions for Crusty’s analysis and proposed system

This document is intended to support Crusty’s own analysis and proposed operating plan. Useful questions to address include:

1. Who is the Delivery Operations / Portfolio Lead?
2. Who owns Product Quality reviews and their turnaround time?
3. Which project managers own which pods, with a maximum of 3–4 active projects each?
4. What shared tool will be the single project source of truth?
5. What are the required Greenlight, Vertical Slice, Alpha, and Release Candidate checklists?
6. What is the escalation policy for unverified builds, missing access/contracts, and blockers older than 24 hours?
7. Which existing projects are Green, Amber, Red, or Blocked after a build-based review?

## Closing observation

The goal is not to add bureaucracy. It is to make the current state of every project visible enough that the right person can act before leadership has to rescue it. The evidence suggests that a rapid batch needs explicit scope, ownership, current-build visibility, quality gates, and release testing; Crusty’s task is to determine the right implementation for Forestly.
