# Forestly website links for scheduled bots

Canonical origin: **https://www.forestlygames.com**. Prefix every path below with this origin. These are website navigation links, not API endpoints. Verified against the dashboard routes on 2026-09-10.

## Rules for every scheduled report

1. Call `forestly_get_website_link_reference` before constructing dashboard links. Resolve current record IDs through read tools; never guess IDs from names.
2. `projectId` and `commitmentId` mean database UUIDs. A commitment public code such as C076, studio slug, Discord ID, and Roblox universe/place ID are different identifiers.
3. Resolve a commitment code using `forestly_list_commitments({publicCode: "C076"})`; use its `id` and `projectId`. Resolve projects with `forestly_list_projects` and studio slugs with `forestly_list_studios`. Continue pagination when needed.
4. Replace placeholders; never publish literal `{projectId}` or sample IDs. Encode query values with URLSearchParams. Use readable labels such as `[Project name - commitments](URL)` or `[C076 - bonus pool](URL)`.
5. Admin links require the recipient to sign in and have access. They do not grant access. Global owner pages require owner access and are unavailable while impersonating. Use a project tab for a developer with project access.
6. Link to the most specific supported destination. Opening an edit/create dialog does not save changes. Do not imply an edit link is a read-only record page.
7. When no record deep link exists, link to its supported containing page and include the record code/name, date, amount and currency as appropriate in the report text.

## Projects and commitments

| Destination | Path | Behavior / access |
| --- | --- | --- |
| Project list | `/admin/projects` | Projects visible to the signed-in user. |
| Studio's projects | `/admin/projects?studio={studioSlug}` | Studio slug, not studio UUID. |
| Include archived projects | `/admin/projects?includeArchived=1` | Exact value 1 includes archived projects. |
| Sort projects by deadline | `/admin/projects?sort=deadline` | Status grouping remains; deadline sorts within groups. |
| Sort projects by creation | `/admin/projects?sort=created` | Default sort; status grouping remains. |
| Combined project filters | `/admin/projects?studio={studioSlug}&includeArchived=1&sort=deadline` | Filters can be combined. |
| New game section | `/admin/projects#new-game` | Scrolls to owner creation section; does not automatically expand it. |
| Project overview | `/admin/projects/{projectId}` | Default overview tab. |
| Explicit overview | `/admin/projects/{projectId}?tab=overview` | Project overview including deadline context. |
| Project commitments / budget items | `/admin/projects/{projectId}?tab=commitments` | Person commitments and generic budget items share this tab. |
| Add commitment / budget item | `/admin/projects/{projectId}?tab=commitments&action=add` | Opens add form; creation still requires permission and submission. |
| Project payment history | `/admin/projects/{projectId}?tab=payments` | Project payments tab; no payment-ID selector. |
| Project notes | `/admin/projects/{projectId}?tab=notes` | Notes tab. |
| Project settings | `/admin/projects/{projectId}?tab=settings` | Project configuration, budgets and dates; edits require permission. |
| Global commitments | `/admin/commitments` | Owner-only cross-project list. |
| Project-filtered global commitments | `/admin/commitments?project={projectId}` | Owner-only filtered list. |
| Specific commitment / budget item | `/admin/commitments?project={projectId}&edit={commitmentId}` | Owner-only; opens that row's edit dialog if present in the filtered results. |
| Specific commitment without project filter | `/admin/commitments?edit={commitmentId}` | Supported; the combined project + edit form above is preferred. |

Only overview, commitments, payments, notes and settings are supported project tabs. Unknown tabs fall back to overview. Project tabs cannot select or highlight an individual commitment/payment by ID. A mismatched project and commitment edit ID will not open the intended dialog. Budget items use commitment IDs and the same links as person commitments. C076 is a lookup code, not a URL parameter or route segment.

## Finance, reports and administration

| Destination | Path | Behavior / access |
| --- | --- | --- |
| Owner overview | `/admin` | Owner-only; other users redirect to projects. |
| PartnerStudio budget section | `/admin#gmg-budget` | Scrolls to the budget section on overview. |
| Global payments ledger | `/admin/payments` | Owner-only payment history. |
| Project-filtered payments ledger | `/admin/payments?project={projectId}` | Owner-only; loads the latest 500 matching payments. |
| Funds / available funds | `/admin/resources` | Owner-only funds and ledger accounts page; no per-record URL. |
| Reports | `/admin/analytics` | Owner-only; no supported URL filter parameters. |
| Acquisition comparison | `/admin/acquisition` | Owner-only; UI selection is not encoded in the URL. |
| Activity log | `/admin/activity` | Owner-only; no individual event URL or project filter. |
| Activity by actor user ID | `/admin/activity?user=uid%3A{actorUserId}` | Prefer user ID over display label; encode the full uid: value once. |
| Global settings | `/admin/settings` | Owner-only global configuration; distinct from project settings. |
| Permissions | `/admin/permissions` | Owner-only; no individual developer/role deep link. |
| Sign in | `/admin/sign-in` | Prefer linking the intended admin destination rather than inventing callback parameters. |

Activity also supports a legacy label filter: construct `lbl:` + `encodeURIComponent(actorLabel)`, then URL-encode that entire query value. For label `Forestly MCP owner`, the URL is `/admin/activity?user=lbl%3AForestly%2520MCP%2520owner`. For the MCP audit user ID `forestly-owner`, use `/admin/activity?user=uid%3Aforestly-owner`. Display labels can change; prefer IDs.

There are no supported individual website URLs for payments, ledger accounts, funding sources, resource lines, activity events, developers, roles, agreement reviews, risks or warnings. Use the relevant project tab or global containing page. Studio navigation is the project-list slug filter; there is no studio detail route.

## Public pages

| Destination | Path |
| --- | --- |
| Home | `/` |
| About | `/about` |
| Games | `/games` |
| Contact | `/contact` |
| RoEmpires | `/games#roempires` |
| Encaved | `/games#encaved` |
| Boss Battles | `/games#boss-battles` |
| Escape Bruno | `/games#escape-bruno` |
| Evil Pets | `/games#evil-pets` |
| Panda Tycoon | `/games#panda-tycoon` |
| Raise a Brainrot | `/games#raise-a-brainrot` |

Public game anchors are curated marketing sections. Do not derive new anchors from arbitrary project names, IDs or Roblox universe IDs.

## Unsupported and legacy links

- `/admin/accounts` and `/admin/funding` redirect to `/admin/projects`; use `/admin/resources` for available funds/account context.
- `/admin/roles` redirects to `/admin/permissions`.
- Do not invent `/admin/commitments/{id}`, `/admin/payments/{id}`, `/admin/studios/{slug}`, `?commitment=`, `?payment=`, `?publicCode=` or record-ID hashes.
- Local search/sort controls are not link parameters unless listed above. Do not serialize unsupported UI state into URLs.
- `/dev/finance` and `/dev/games` are development previews, not report destinations.
- `/api/...` endpoints are not human dashboard links.

## Construction example

```js
const url = new URL('/admin/commitments', 'https://www.forestlygames.com');
url.search = new URLSearchParams({
  project: commitment.projectId,
  edit: commitment.id,
}).toString();
// Use url.href in a Markdown link labelled with commitment.public_code/name.
```

Suggested scheduled-bot instruction: "Before adding Forestly website links, read forestly_get_website_link_reference. Resolve IDs with read tools, use the documented route/query combinations, link each project or commitment to its most specific permitted destination, and use containing-page links with identifying text for records without deep links."

## Maintenance

The MCP response and this guide must stay synchronized when routes change. Route sources: `src/app/admin/(shell)`, `src/app/(marketing)/games/page.tsx`, `src/components/admin/ProjectWorkspace.tsx`, `src/components/admin/CommitmentsPanel.tsx`, and `src/lib/admin/permissions.ts`.
