# CWC dashboard implementation plan — 24 December 2026

**Status: approved; local implementation and verification performed 24 December 2026.** Source: dashboard screenshot and UI-01 through UI-34 audit in this conversation. Baseline: `dev2.0` at `c51999d0`, route `/`. See the handoff below for evidence and exclusions. No release or managed content publication approved.

**Goal:** An employee can start a request, see trustworthy personal totals and find the next action. Approvers and agents see their authorized work without leaving the same home page. Keep Citadel branding, existing navigation destinations, department accents, announcements and workflows. The prior 66/100 and target 90/100 are design judgments, not release criteria.

**Architecture:** Keep the React/TypeScript page as the composition layer. Use existing Express/Prisma list authorization and shared server predicates for totals and drill-downs. Reuse existing inboxes and catalogue; no new workflow, reporting engine, schema migration, or new dependency planned. No edits to workflow versions, transitions, approval rules, role grants, CRM or Credit business logic.

## Sequence and ownership

| Stage | Lead | Estimate (engineer-days) | Dependency and exit | Status |
|---|---|---:|---|---|
| 0 Baseline | Engineering + QA | 1 | Approved scope, role fixtures, baseline and outcome matrix | Source and isolated fixtures; no restored-tenant comparison |
| 1 Trust and recovery | Backend + frontend | 3–5 | Stage 0; totals reconcile, failures isolated, inactive links removed | Implemented and tested locally |
| 2 Employee journey | Frontend | 3–4 | Stage 1 contracts; creation, drill-downs and responsive recent list work | Verified through wizard selection |
| 3 Work and discovery | Full stack | 4–6 | Stages 1–2; authorized queues, navigation and catalogue search agree | Implemented; positive work counts tested with fixtures |
| 4 Content and consistency | Frontend + owners | 2–3 | Apply tokens and accessibility throughout; final review after Stage 3 | UI implemented; content approval pending |
| 5 Regression and handoff | QA + engineering | 1–2 | All earlier gates; evidence and remaining approvals recorded | Local gates below; not production sign-off |

## Implementation handoff — 24 December 2026

The register below is the original acceptance checklist. Evidence by finding:

- **01, 02, 06, 28** — `backend/src/__tests__/request-dashboard.test.ts`: 9 passing against isolated PostgreSQL. Authenticated full-history counts, exact paginated sets for employee and privileged identities, action ownership, workflow finality, disabled transitions, conflicting filters, confidentiality, deleted and foreign rows. Completed requires a terminal result and a known positive outcome. Unknown final outcomes remain in All. `HIRING_MANAGER`, not the Finance `MANAGER` type, controls the hiring review case.
- **03, 05, 25, 26, 27, 32** — `frontend/src/__tests__/Dashboard.test.tsx`, `frontend/src/pages/MyRequests.dashboard.test.tsx`, `frontend/src/__tests__/requestSummary.test.tsx`: independent failures and retries, account changes, keyboard links, plain-text summaries, unknown status fallback, empty actions, Back and scoped filter logic. Chromium matched all four destinations for 55 fixture requests: 52 open, 1 needing action (within open), 1 completed, 55 all.
- **04, 20** — `backend/src/__tests__/dashboard-search.test.ts`: 6 passing including published ESM, tenant segregation, role entitlements, pagination and confidential team requests excluded on both search routes. `frontend/src/components/dashboard/SearchResults.dashboard.test.tsx` and Chromium: picker, Escape/focus return, Ctrl+K and service results. Eight authorized links opened wizards across IT, Finance, Executive Services and HR. HR required a temporary isolated type because all seeded HR types were drafts. Removed that fixture; original seven published and seven draft types remain. No existing draft published.
- **07–12, 14–15, 24, 30–31, 33** — authenticated Chromium employee and administrator: 1920, 1440, 1366, 1280, 1024, 768, 390, 375 and 320px wide; no document overflow. At 1440×900 with pinned navigation, four columns, first request or empty state visible. CSS zoom reflow proxies at 125%, 150%, 200% also had zero horizontal overflow. Axe WCAG 2 A/AA and 2.1 AA scans of both dashboards in light and dark at 1440×900 had no reported violations after addressing contrast. These scans are not a manual accessibility certification.
- **16–19, 21, 29** — `frontend/src/components/layout/DashboardNavigation.test.tsx`: pin, disclosure, overflow cue, unread counts, scoped totals shared across surfaces, revocation and retry. Browser role checks: staff, admin, agent, CEO and agent+CEO. Workloads are distinct, not additive. Verified rail collapse and scrolling; nonzero badges were component-tested, not a live approval/reassignment cycle.
- **22, 23, 34** — compact local notice retained. Only English is registered; dashboard strings live in `frontend/src/i18n/en.json`. Existing Contact Support destination retained without sending email. Privacy and Terms placeholders omitted until approved URLs exist.
- **13 — content draft only.** Preview for owners (not written to a tenant): IT Support — “Get technical help or request equipment, software or email access.” Group HR — “Ask HR about employee services and available support.” Group Finance — “Submit a purchase requisition and track its progress.” Executive Services — “Request business travel arrangements.” Recheck wording against that tenant’s published types before applying. Confirm policy destinations and mailbox ownership separately.

**Checks:** frontend Vitest 164 files / 915 passed. Default backend Jest 364 suites / 3,214 passed, 41 skipped; opt-in request and search runs above reported separately, not added to the default total. Both TypeScript checks and builds passed; backend lint 0 errors / 2,111 warnings. Vite reported large chunks. `git diff --check` passed. Local browser checks used a separate app, database and test identities, not the user's login or the development database.

**Not verified:** native browser zoom, full keyboard/screen-reader walkthrough, quantitative performance deltas, exact restored tenant graph and comparison to pre-change authenticated sessions, live notification delivery and end-to-end form submission. Review these before release. No workflow or permission changes, commits, deployment or live data edits.

Estimates include focused tests, exclude waiting for content approvals or authenticated access. Re-estimate if workflow outcomes cannot be classified from existing data. Run independent legal and content review from Stage 0. Keep one editor for Dashboard.tsx; integrate shared changes once. No commits, production operations or live content writes under this plan.

## Stage 0 — first actions after approval

1. Recheck branch, HEAD and working tree. Preserve unrelated changes. Record existing type, build and test failures before edits.
2. Prove backend tests use an isolated disposable test database, not local `help_center` or production. Stop DB-dependent tests if isolation is uncertain.
3. With approved local sessions capture desktop and mobile baselines for employee, approver, agent and combined-role accounts. Include empty and populated states, announcements, pinned and collapsed rail. Record the first visible request and whether every nav item scrolls into view.
4. Trace `backend/src/controllers/request.controller.ts:76–210`, `backend/src/security/request-list-scope.ts` and `frontend/pages/MyRequests.tsx:40–97`. Document tenant, deletion, confidentiality, requester and participant conditions, including exceptions. Compare to request detail visibility.
5. Compare `backend/src/constants/requestStatuses.ts:14–67` and `frontend/constants.tsx:111` with request detail actions and approved read-only local workflow evidence. Record per desk/status: terminal, outcome, actionable actor, source and display label. Include reopened, cancelled, rejected, reimbursement, HR and payment cases. Do not infer completion from a name, historical approval or timestamp.
6. Trace `frontend/pages/ApprovalCenter.tsx:83–129` and `frontend/pages/AgentDashboard.tsx:62–169` to actual default filters, pagination totals, scope, date range and delegation. Check the agent URL parser before generating links.
7. Trace visible desks and published request types through `frontend/src/services/serviceDesk.service.ts:34–58` and the creation route `frontend/App.tsx:349`. Verify preselection, restricted desks and direct navigation. Do not use admin listing methods for employees.
8. Obtain approved legal destinations, support contact and service descriptions from owners. Record missing assets; never invent URLs or overwrite managed data.
9. Define tests for count/list parity, individual API failures, permissions and keyboard navigation before implementation. Capture baseline request volume and loading movement.
10. Review the proposed defaults below against the evidence. Escalate contradictory outcomes rather than modifying shared workflow constants to fit a card.

## Recommended decisions and contracts

- **My Open Requests** includes all currently active requests created by me, including the subset **Needs My Action**. Show “Included in open requests” to clarify overlap. The old dashboard excludes ACTION_REQUIRED from open; My Requests currently excludes terminal statuses only. Do not sum the cards. Approvals, assigned work and unread notifications are separate.
- **Completed Requests** counts successful terminal outcomes only. Backend RESOLVED_STATUSES is a narrower resolution-time metric; CLOSED_STATUSES includes unsuccessful outcomes. Neither is automatically the dashboard success set. Use reviewed outcomes, not broad edits to either collection. If success cannot be determined reliably, require sign-off for an explicitly labelled **Closed Requests** metric with a matching all-terminal filter instead. Retain access to rejected/cancelled requests through All.
- **Proposed API:** authenticated `GET /requests/my-summary` relative to the API prefix, before request-ID routes. Derive tenant and requester from the authenticated principal, not a caller ID. Return existing success envelope with numeric `open`, `needsAction`, `completed` and `asOf` timestamp. Prefer one scoped aggregate where possible. Do not retrieve all rows into the browser. Keep existing list and agent endpoints backward compatible.
- **Proposed links:** `/my-requests?view=created&bucket=open`, `bucket=needs-action`, `bucket=completed`, and `bucket=all` for View all. The new bucket is an allowlisted filter on the existing list, intersected with visibility and self scope before count and pagination. Reject ambiguous combinations with legacy status or participant filters; preserve legacy behaviour when bucket is absent. My Requests currently defaults to open, so View all must explicitly select all. Reset page and incompatible filters on bucket changes. Preserve refresh, browser history and existing shared/all views.
- **Recent** means five newest submissions, using current createdAt descending order plus deterministic tie-breaker. Label updated time separately. Keep chronological order; surface urgency through the action card and row guidance. No new per-row network requests.
- **Authorization and errors:** never assume a user has approval authority from a notification or role title. Hide unauthorized sections, distinguish denied access from temporary failure, and suppress stale responses after identity changes. No fallback to a global request list while identity is unavailable.

## Implementation register

All items start open. Priorities follow the individual audit entries, not the inconsistent summary totals. S = localized change, M = multi-component or contract work, L = cross-domain integration. Efforts overlap; use stage estimates for scheduling. For each row: reproduce or write a failing test, implement the smallest change, rerun, and attach test name or visual evidence before closure.

File keys below are repository-relative:

- **D** `frontend/pages/Dashboard.tsx`; **M** `frontend/pages/MyRequests.tsx`; **F** `frontend/App.tsx`.
- **R** `backend/src/routes/request.routes.ts`, `backend/src/controllers/request.controller.ts`, `backend/src/security/request-list-scope.ts`, `frontend/src/services/request.service.ts`. Proposed new shared predicate module `backend/src/services/requestDashboard.service.ts` if no equivalent exists.
- **N** `frontend/src/components/layout/LeftRail.tsx`, `MobileDrawer.tsx`, `TopBar.tsx`, `navConfig.ts` in the same folder.
- **W** `frontend/pages/ApprovalCenter.tsx`, `frontend/src/services/approval.service.ts`, `frontend/pages/AgentDashboard.tsx`, `backend/src/controllers/agent-dashboard.controller.ts`.
- **C** `frontend/src/services/serviceDesk.service.ts`, `frontend/pages/CreateRequest.tsx`, `frontend/App.tsx:349`.
- **S** `backend/src/controllers/search.controller.ts`, `frontend/src/services/search.service.ts`, `frontend/pages/SearchResults.tsx`.
- **T** `frontend/constants.tsx`, `frontend/src/i18n/en.json` and other registered locale resources identified at baseline.

### Stage 1 — correct the numbers before making them clickable

| ID | Priority | Size | Files | Change and acceptance test |
|---|---|---|---|---|
| UI-02 | P1 | M | R, T | Implement reviewed outcome predicates first. Successful completion counts; rejection, cancellation and active intermediates never count as success. Existing reporting and transitions remain unchanged. |
| UI-06 | P1 | M | R, D, W | Derive requester action from authoritative eligibility, not just one enum. An approval-only user sees no requester task for that approval; separate role cards follow in Stage 3. |
| UI-01 | P1 | M | R, M, D | Add summary and list filters using the same predicates. Replace the 50-row client calculation with totals and a separate five-row request. Compare every card against filtered pagination totals with more than 50 submissions, including older open work. |
| UI-03 | P1 | M | D:203–225, 309–313 | Independently load summary, recent requests, announcements and desks. Model loading, known zero/empty, success and error. Render an unavailable indicator and scoped Retry. Fail each request separately; other sections stay usable and retry only refetches the failed section. |
| UI-27 | P2 | M | D:412–439, T, M | Reuse established status presentation across dashboard, list and detail. Test every supported status and an unknown value; show a translated neutral fallback, never raw enum text or guessed progress. |
| UI-23 | P1 | S | F:121–134 | Replace placeholder spans with approved destinations or omit unpublished links. Check keyboard navigation, destination response and owner-confirmed mail address without sending mail. Track publication separately if content is pending. |

### Stage 2 — create, follow and reopen requests

Suggested page order: greeting with New Request, applicable announcements, personal metrics, compact role links when entitled, service desks, My Recent Requests. Use existing UI primitives. Proposed extractions only as needed: `frontend/src/components/dashboard/RequestPicker.tsx`, `RecentRequests.tsx`, `DashboardMetrics.tsx` and `frontend/src/hooks/useDashboardData.ts`.

| ID | Priority | Size | Files | Change and acceptance test |
|---|---|---|---|---|
| UI-04 | P1 | M | D:243–252, C | Add New Request beside greeting. Use one searchable, keyboard-accessible picker for authorized desks and published types. Follow the existing category wizard; preselect only verified supported inputs. Test each desk, no access, no matches, Escape and return focus. No automatic IT redirect or submission. |
| UI-25 | P2 | S | D:396–397 | Reuse picker for “Create your first request” only on a successful empty history. With no available services, explain how to get support; never offer a dead button. |
| UI-05 | P1 | M | D:271–289, M, R | Use full-card links for known counts with focus and hover. Test Enter, new tab, refresh, Back, zero matches and old bookmarks. Show the selected filter and reconcile total, not page length. |
| UI-26 | P1 | S | D:414–425 | Link the reference using the existing reference/ID fallback. Keep row clicks without intercepting text selection, modifier clicks or nested controls. Test one keyboard stop per destination. |
| UI-07 | P1 | S | D:298–357 | Use available panel width and desk count. Four desks form one wide row, two pairs at intermediate widths and one column on phones. Test one through five desks and rail changes. |
| UI-08 | P2 | S | D:324–352 | Use 16–20px padding, 40–44px icons and natural equal row heights. Reserve arrow space. Long text wraps without overlap or forced cropping. |
| UI-10 | P2 | S | D:277, 325 | Inspect computed border styles. Use the same neutral theme border, radius and resting shadow for both card types. Focus remains clearly distinct. |
| UI-11 | P2 | S | D:241–295 | Start with 24px page/section spacing, 20px greeting gap and 16px gutters. Reduce surplus padding; compare before/after without shrinking readable text. |
| UI-12 | P2 | S | D:273–287 | Neutral known zeros, stronger emphasis for positive actionable counts, text labels even without colour. Zero, unavailable and loading must be distinguishable. |
| UI-09 | P1 | M | D:360–452, F:253 | At 1440×900, four desks, no announcements and standard zoom, show first request or meaningful empty content without scrolling. At shorter heights verify full reachability and footer clearance. Keep announcements visible. |
| UI-31 | P1 | M | D, F, N | Adapt metrics independently of desk count. Stack greeting and CTA when needed. Present compact mobile rows with reference, status and next action. Verify the Stage 5 matrix, no page-level horizontal scroll or hidden actions. |

### Stage 3 — role-aware work and discovery

| ID | Priority | Size | Files | Change and acceptance test |
|---|---|---|---|---|
| UI-29 | P2 | L | D, W, N | Share one authenticated workload read per source. Use verified unfiltered ITSM approval pagination total linking to `/approvals?scope=itsm`; label it “Service desk approvals”, not all approvals. Use agent queue counts with matching mine/open scope and explicit range. Show verified overdue subset when available. Retain existing Credit access separately. Combined roles see each authorized action once, no summed workload or admin-only data by default. |
| UI-18 | P2 | M | N, W | Reuse workload state for matching nav destinations. If a combined inbox cannot expose a matching total, label a scoped sublink instead of attaching a misleading global number. Omit zero/error badges. Refresh on relevant invalidation or return, not per component polling. Verify changes after decisions, reassignment and logout. |
| UI-28 | P2 | M | D, R | Return minimal verified requester-action metadata with list data if needed. Link to existing request detail for a response, not a new mutation. Test actionable, waiting, unavailable and changed ownership; uncertain evidence shows “View details”, not a confident instruction. |
| UI-16 | P2 | S | N:LeftRail.tsx:60 | Test existing scroll region first. Add an overflow cue only when content remains. Ensure focused last item scrolls above the pin control at short heights. Record whether any actual obstruction was reproduced. |
| UI-17 | P2 | S | N | Use pushpin and explicit Pin/Unpin sidebar labels. Expose accessible toggle state, retain persistence and differentiate selection styling. Test keyboard, hover and collapsed state. |
| UI-19 | P2 | M | N | Add Tools/Admin disclosure buttons with expanded state. Preserve preferences per account, expand active group and avoid empty unauthorized groups. Verify direct links, refresh, mobile drawer and keyboard access. |
| UI-20 | P2 | L | S, N, C | Extend the existing request/article/user search contract with authorized services. Share catalogue eligibility and destinations with the picker. Preserve permitted user results and KB restrictions. Group results with keyboard access, helpful empty guidance and retry. Change both placeholders only when supported. Check shortcut conflicts before adding Ctrl/Cmd+K. Test draft, inactive and other-tenant exclusions. |

### Stage 4 — shared presentation and content

| ID | Priority | Size | Files | Change and acceptance test |
|---|---|---|---|---|
| UI-13 | P2 | S | C, D | Draft concise employee tasks for each desk, verify against available types and obtain owner sign-off. Keep descriptions managed. Preview wrapping locally. Record approved publication and read-back separately; do not silently seed or overwrite tenant content. |
| UI-14 | P3 | S | N, D:81–86 | Share one icon map keyed by immutable desk code. Compare desktop, mobile and cards, including fallback. Preserve department colours and managed names. |
| UI-15 | P3 | S | D:351–352 | Use a decorative right arrow for internal links, hidden from screen readers. Verify contrast and no collision at zoom. |
| UI-21 | P3 | S | N, bell component reached from TopBar | Inset badge and announce unread count. Check 0, 1, 10 and 100+, touch and zoom. Do not conflate notifications with tasks. |
| UI-22 | P3 | S | `frontend/src/components/ui/EnvironmentBanner.tsx`, F | Compact the local indicator and align dismiss control. Verify wrapping, dismissal and unchanged environment detection and safety wording on shared routes. |
| UI-24 | P3 | S | F:121–134 | Reduce footer padding, align and wrap links. Test short pages, long pages, mobile and keyboard focus. Preserve corporate identity and approved links. |
| UI-30 | P2 | M | D, N, F | Measure both themes. Require 4.5:1 for normal text, 3:1 for large text and meaningful control graphics, visible unobscured focus and non-colour status cues. Record ratios and manual keyboard results. |
| UI-32 | P2 | S | D:90–113, 258–308 | Share responsive loading geometry. Use a compact placeholder when desk count is unknown. Avoid blank announcement blocks after load. Test slow responses, busy announcements, reduced motion and layout shift against baseline. |
| UI-33 | P2 | M | D, N | Reuse existing theme primitives, replace local mouse style mutations with CSS hover/focus states and remove duplicate styles in touched areas. Verify theme parity without unrelated global token changes. |
| UI-34 | P3 | M | D, M, N, T | Translate labels, picker, failures, empty states and dates using active locale and relative-time formatting. Check missing keys, long labels, singular/plural, greeting day boundaries and timestamps. Keep admin-managed descriptions separate. |

## Stage 5 — evidence required before handoff

Proposed tests (extend equivalent suites if present): `backend/src/__tests__/request-dashboard.test.ts`, `backend/src/__tests__/dashboard-search.test.ts`, `frontend/pages/Dashboard.test.tsx`, `frontend/pages/MyRequests.dashboard.test.tsx`, `frontend/src/components/layout/DashboardNavigation.test.tsx`, `frontend/pages/SearchResults.dashboard.test.tsx`.

- [ ] Backend integration: zero, 50 and 51+ own requests; older actionable item; deleted, shared-only, confidential, cross-tenant and other-user records. Test both ordinary and privileged users. On stable fixtures compare each metric with total and exact paginated reference set. Test rejected, cancelled, reopened, ambiguous outcomes and invalid filter combinations. Verify list/count scope cannot broaden via parameters.
- [ ] UI integration: fail and retry each independent source; check no false zeros, no stale identity, no duplicate reads on drawer open, no disclosure after role revocation. Compare pending and assigned badges to their exact destination filters. Test keyboard-only picker, search, table, focus return and reduced motion.
- [ ] Browser: approved local employee, approver, agent, multi-role and admin sessions. Test 1920×1080, 1440×900, 1366×768, 1280×720, 1024×768, 768×1024, 390×844 and 375×667. Repeat representative desktop tests at 125%, 150%, 200%, pinned/auto-hide, light/dark, with and without announcements. Capture redacted before/after screenshots and measured contrast. Check shared shell on My Requests, Approvals, Support Queue and a non-dashboard route.
- [ ] Confirm request creation reaches the correct existing form for each visible desk. Verify submission only in approved isolated fixtures. Check request detail Back, search groups, legal links and footer. No real emails or production writes.
- [ ] Compare network volume, latency and layout movement with baseline. Reject unbounded list downloads, one query per row, duplicated badge fetches and new polling loops.

Commands for implementation only, from respective package directories after isolation checks:

- Backend: `npm test -- request-dashboard dashboard-search`, `npx tsc --noEmit`, `npm run build`, `npm run lint`, `npm test`.
- Frontend: `npm test -- Dashboard MyRequests.dashboard DashboardNavigation SearchResults.dashboard`, `npx tsc --noEmit`, `npm run build`, `npm test`.
- Root: `git diff --check`, `git status --short`, review scoped diff and new files. Add the required dated `CHANGELOG.md` entry for implemented code. Record actual suite counts, baseline failures, remaining external gates and evidence against each row. A missing session or unapproved content is pending, not passed.

## Rollout and rollback

Keep additions backward compatible. Verify backend first, then local frontend, then seek separate release approval. If summary is unavailable, show unavailable and retry, never substitute page-derived totals. If counts disagree or visibility widens, stop rollout and disable the affected surface or restore the last approved UI before retiring any new API. Preserve existing list URLs and workflows. Any managed-data change needs a separately approved scoped preview, backup, apply and read-back. No production deployment is authorized by accepting the engineering plan.
