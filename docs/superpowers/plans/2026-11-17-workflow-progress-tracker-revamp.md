# Request Workflow Progress Tracker — History-Backed Revamp Plan

Date: 2026-11-17. Status: IMPLEMENTED FOR APPROVED JOURNEY-ONLY SCOPE; local journey checks passed; production review remains separate.

## Verification update (2026-12-20)

- Show the newest 500 events through the request snapshot in chronological order, with partial-history warning. The API regression used 502 history rows on a disposable DB, including one newer than the request version. Missing tenant scope returns no history. No schema, workflow execution, authorization, or historical record changes.
- One responsive timeline replaces the duplicated layouts and positional fallback. Only the current visit uses the matching compiled step’s final flag and label. Event disclosures explain the recorded source status; approval details stay in ApprovalChain.
- 25 focused backend tests; default isolated PostgreSQL 16/Redis 7 run: 361 suites / 3,192 tests passed, 6 suites / 25 tests skipped. Backend build and lint passed with warnings. Frontend: 26 focused, 154 files / 829 tests passed, Vite build passed. Standalone frontend typecheck still reports the identical three unrelated diagnostics in CrmOpportunities, DashboardWidgets.test and ApplicationPartiesWorkspace.
- Chromium component harness with real cockpit, stepper and app CSS, unrelated panels isolated: 100%, 200% and 400% browser zoom (1360, 680 and 340 CSS px), keyboard expansion/collapse, event detail, Escape, focus return and overflow checks passed. HR, IT, direct Finance close, executive rejection, missing history, SLA and 500-event cases are test fixtures, not live ticket changes. Earlier authenticated Finance checks below were not rerun on this build.
- Pending: authenticated full-page release smoke test and deployment review. Possible Paths remains deferred. No deployment or test-account activation performed.

## Historical implementation status (2026-11-18)

- Implemented the additive, read-only `workflowJourney` detail projection and actual-history UI for the approved journey-only scope. No schema migration, historical repair, workflow publish, or request-data write was made.
- Read-only local sample review: FINANCE-00029 is pending CFO, has a CEO-approved/CFO-pending approval pair, and its only recorded transition ends at the current status; classify the earlier history as partial rather than guessing a CEO rejection. FINANCE-00031 is closed with seven recorded transitions through CEO/CFO/Group DCEO approval and payment/close; its history has no rejection transition. No names, comments, or raw activity metadata were added to this plan. The local sample also contains cancelled requests at version 1 with no history, so version 1 alone is not sufficient to call empty history complete.
- Authenticated local UI smoke check succeeded for FINANCE-00031 as its requester: the mobile workflow sheet displayed only its recorded journey, timestamps, and `Closed` outcome, without a completion fraction or rejection alternative. The user-provided FINANCE-00029 screenshot confirms CFO pending, an explicit incomplete-history notice, and no CEO rejection completion tick.
- On 2026-11-18, the default backend CI command passed against disposable PostgreSQL 16/Redis 7 `help_center_test`: 361 suites passed, 6 skipped; 3,188 tests passed, 25 skipped. Frontend full suite/build passed: 154 files and 814 tests. The separately opted-in `AGENT_DASHBOARD_FIXTURE_DB=help_center_test` suite was also tried and failed 3 tests because it creates an `AGENT` role already created by the seed; that opt-in is not part of the default CI command.
- Request-detail controller regression coverage now verifies requester, same-tenant admin, same-team agent and designated approver projection; unaffiliated same-tenant and cross-tenant admin denial before history projection. Existing access-service tests cover confidential-access rules. Additional regression coverage verifies partial CFO history despite separate CEO approval, reopen/repeated visits, duplicate event IDs, workflow-version remap labeling and the 500-event cap.
- Remaining release gates: representative non-Finance/legacy history fixtures, broader keyboard/zoom/long-history/SLA UI checks, and deployment review. No deployment was performed.
- Per the approved recommendation, the full `Possible paths` graph in Phase 3 is deferred. Do not treat that separate review gate as delivered or infer authorization from the journey display.

## Goal and scope

Make the request-detail right-hand workflow tracker truthful: a green tick means the request actually visited that status, not merely that the status appears earlier in a configured workflow. Show the actual journey, current state, terminal outcome, and possible future branches separately. Apply to all request types using `WorkflowStepper`, not only Finance. Preserve workflow execution, approval authorization, SLA computation, Workflow Designer publishing, and request data unchanged. No schema migration or production data repair is assumed; add one only if discovery proves the existing history contract insufficient.

## Evidence and current baseline

- `frontend/pages/RequestDetail.tsx:90-109,228-263` maps `requestType.workflow.steps` into an ordered status list and passes approvals into `WorkflowCockpit`.
- `frontend/src/components/request-detail/WorkflowCockpit.tsx:175-189,319-333` renders the same `WorkflowStepper` on desktop and mobile.
- `frontend/src/components/request-detail/WorkflowStepper.tsx:266-395` derives progress from current status, display order, `resolvedAt`, and a partial approval-type map. Terminal paths at 280-294 and 330-350 can tick all configured statuses; in-progress paths at 309-323 can tick an unchosen rejection branch. The `STATUS_ORDER` fallback at 326-385 guesses positions across workflows. Its 407-409 completion flag, 521-535 header/count, and 438-454 truncation inherit those errors. No dedicated stepper tests were found in the inspected frontend tree.
- `backend/src/controllers/request.controller.ts:1494-1594,1654-1657` returns configured steps and approvals but does not include `WorkflowHistory` on request detail. `assertRequestAccess()` at 1628-1634 already protects the detail response; any new history projection must remain behind this check.
- `backend/prisma/schema.prisma:896-915,930-1007` distinguishes compiled ordered `WorkflowStep` rows from versioned graph nodes/edges. `WorkflowHistory` at 1011-1034 stores request, from/to status, version and timestamp; `backend/src/services/workflowCommand.service.ts:306-379` records a history row and STATUS_CHANGE activity for governed transitions. `frontend/src/components/request/useRequestDetail.ts:282-302` already refetches the request after actions.
- Screenshot evidence: FINANCE-00029 pending CFO shows an earlier CEO rejection tick; FINANCE-00031 closed shows all visible rejection alternatives ticked despite the activity feed showing Group DCEO approval and payment/close. Screenshots establish display defects, not a complete audit of the two records' DB history.

## Product contract (recommended default; review before implementation)

1. **Actual journey** is primary: initial/request-created status, then each proven `toStatus` in chronological order. Show repeated visits separately when a request is returned/reopened; each occurrence gets its own stable event key. Green/completed means *visited and exited*, not merely approved. Current status is blue if active; terminal status has a distinct outcome icon/label (Closed, Rejected, Cancelled, Completed). Never give a rejection decision a green check merely because the request progressed elsewhere.
2. **Possible next paths** are secondary: use the published workflow graph/compiled scoped transitions, not global `STATUS_ORDER` or guessed adjacency. Approval/rejection branches are alternatives, never sequential milestones. On a terminal ticket, hide or collapse possible paths; unchosen paths are neutral and explicitly `Not taken`, never `Upcoming` or `Completed`.
3. **Count** means confirmed visited events/statuses only. Do not show a misleading `6/18` completion fraction when 18 includes mutually exclusive branches; use `Current stage` for active tickets and a separate `Journey` event count if useful. Avoid claims such as `100%` for rejected/cancelled work.
4. **Evidence hierarchy:** immutable workflow history is authoritative for transitions, current `Request.status` for present state, and request creation for the initial state. Approval rows add actor/decision detail only; they do not prove a status transition. STATUS_CHANGE activities may be used for explicitly verified historical coverage, not by parsing free-text messages or silently manufacturing history. If older history is incomplete or conflicts with the current status, show `Earlier journey unavailable`/`History incomplete` plus the verified current state; fail closed on checkmarks and expose the discrepancy to diagnostics. Do not mutate old requests in this feature.
5. **Versioning:** the journey records historical status codes/labels at time of occurrence where available; current compiled steps/active graph describe *today's possible paths*, not the history of a ticket before a workflow publish/remap. For a missing historical label, use the shared status-label helper with a safe fallback; do not relabel a historical decision from the current graph. A status-remap event must be distinguished from a user decision using its existing source/metadata.

## Phase 0 — Read-only discovery and contract sign-off (P0; no writes)

- [ ] Inspect exact request ID, tenant, status, `resolvedAt`, approvals, workflow-history rows ordered by `requestVersion, createdAt, id`, and STATUS_CHANGE activity metadata for FINANCE-00029 and FINANCE-00031 in the approved local environment. Do not assume screenshot reference IDs are UUIDs; resolve through the authenticated request path or a read-only tenant-scoped query. Redact names/comments in plan/test artifacts.
- [ ] Sample one early cancellation, CEO/CFO/DCEO rejection, Finance direct close from `AWAITING_PAYMENT_CONFIRMATION`, reopened/returned request, and legacy ticket before history was introduced. Record whether history starts at creation, whether all controller paths use the command, whether any status-remap has a special source, and whether historical graph versions are available. Record missing/duplicate/out-of-order rows as evidence, not auto-fix candidates.
- [ ] Decide: whether the main UI shows all historical transitions or groups safe consecutive internal transitions; whether `Possible paths` is a short list of next authorized actions or a read-only full graph. Recommended: complete actual journey + collapsed read-only full graph, and actionable next transitions left to `DecisionPanel`. Decide if actor identities/timestamps visible to requester vs agent need different projection. No arbitrary history backfill.
- Gate: documented fixtures and product semantics, including the incomplete-history case, before coding.

## Phase 1 — Read-only API contract (P1; backend)

- [x] In `backend/src/controllers/request.controller.ts`, add the narrow, ordered `workflowJourney` projection to `GET /requests/:id` after access authorization. The dedicated service explicitly scopes request/tenant, selects only safe fields and caps at 500 events; no comments, actors or metadata are returned.
- [x] Add evidence-based complete/partial/unknown classification, including version-1 initial-status validation, chain/current-state agreement, remap source retention and capped-history uncertainty.
- [x] Extend the frontend request type additively; no new endpoint was needed.
- [x] Add controller/service tests for authorized requester, same-tenant admin, team agent, designated approver, unaffiliated same-tenant and cross-tenant denial; verify no history query after denied controller access, minimal projection, empty/partial/mismatched/capped histories, and no projection writes. Confidential-access policy remains covered by the existing `requestAccess.test.ts` matrix.
- [x] Backend targeted tests/build and the isolated default full suite passed; the Finance samples match the recorded status/tenant evidence. No workflow mutation behavior or request data was changed.

## Phase 2 — Pure journey projection and UI (P1; frontend)

- [x] Implement the pure journey projection helper in `WorkflowStepper.tsx`: it consumes journey, current status and creation details; uses event IDs; distinguishes repeated visits, rejection, cancellation, terminal outcomes and unknown history. It deduplicates only identical event IDs.
- [x] Refactor the active `WorkflowStepper` path to use actual history/current status, show incomplete-history notice, retain SLA pause logic on the current active status, show explicit terminal outcomes, preserve remap labels, and avoid completion fractions. Legacy positional helper removed on 2026-12-20.
- [x] Wire the journey into `RequestDetail.tsx` and `WorkflowCockpit.tsx` for desktop/mobile. Full Possible Paths stays deferred; no guessed graph was added.
- [x] Finish accessibility verification for keyboard/focus behavior, 200% zoom/small viewports, and long-history expansion; current implementation has list semantics, state labels, reduced-motion handling and timestamps.
- [x] Add Vitest/Testing Library coverage for FINANCE-00031 terminal closure, FINANCE-00029 partial CFO with separate CEO approval evidence, rejection/cancellation, repeats/reopen, duplicate IDs, remap labeling and unavailable history. Additional cases covered on 2026-12-20.
- [x] Frontend focused/full tests and production build passed; user screenshot and local mobile smoke checks show no false-green branches for the two Finance examples.

## Phase 3 — Optional graph/branch revamp (P2; separate review gate)

- [ ] If users need an overview of *possible* workflow paths, design a small read-only graph or grouped branch card. Resolve exact active graph from `WorkflowVersion`/compiled `WorkflowTransition` for this request type and tenant; distinguish authored graph from actor-authorized next actions and global fallbacks. Validate behavior for workflows sharing statuses and workflow versions published after ticket creation.
- [ ] Render exclusive outcomes as forks, e.g. CEO decision → Approved **or** Rejected. Mutually exclusive alternatives never share a sequential green connector. Keep `DecisionPanel` the only action surface; the visual graph is explanatory, not a status mutation control.
- [ ] Run design/QA with Finance, HR, IT, onboarding/offboarding and chargeback; confirm labels and terminal semantics. This phase can be postponed without blocking the truthful journey fix.

## Rollout, verification and rollback

- [x] Use the local environment first. FINANCE-00029 screenshot confirms CFO pending, incomplete history and no CEO rejection tick; FINANCE-00031 mobile smoke check confirms its recorded close journey. Read-only DB sampling compared the visible journey evidence with recorded history, approvals and status.
- [x] Run the default backend CI command on disposable PostgreSQL 16/Redis 7 and frontend full suite/build. Result: backend 361 suites/3,188 tests passed (6 suites/25 tests skipped); frontend 154 files/814 tests passed and build succeeded. The optional dashboard fixture failure is documented above and is not part of default CI.
- [x] Add controller-level access checks for requester, same-tenant admin, team agent, designated approver, same-tenant unaffiliated user and cross-tenant admin; denial is verified before history projection.
- [x] Add representative non-Finance/legacy workflow fixtures and complete the broader authorization, confidential-role, SLA, accessibility and mobile/long-history regression matrix.
- [x] Complete the remaining keyboard/zoom/long-history expansion, SLA pause/terminal UI and mobile-cockpit regression checks. Record any pre-existing failures separately with evidence.
- [ ] Deploy only after review. Prefer an additive API and a frontend feature flag or reversible component switch if history coverage is uncertain. Monitor request-detail latency, history-projection errors, mismatch/partial rates and user-reported false ticks; no raw sensitive history in logs. Roll back UI presentation first without changing status/history/approvals. Any DB changes or historical repair require separate backup-first approval and dry run.
- [x] Updated `CHANGELOG.md` for the implementation, preserving unrelated entries. No commit, workflow publish, push or deployment was made.

## Definition of done

- An unvisited rejection, cancellation, skipped payment step or future branch is never green in any active or terminal request.
- FINANCE-00029 shows CFO pending as current and CEO rejection as unvisited; FINANCE-00031 shows only its proven approvals/payment/closure events, with no rejection ticks.
- Current status and terminal badge agree with request data; incomplete legacy evidence is visibly incomplete; repeated visits remain distinguishable.
- Requester/agent access boundaries, SLA meaning and workflow actions are unchanged. Backend/frontend focused + full relevant tests, builds and authenticated local readback are recorded before release.

Decision resolved (2026-11-18): actual journey is the primary view; a full Possible Paths view is deferred to a separate review/release gate.
