# CWC 2.0 production stabilisation — implementation plan

**Date:** 20 December 2026 (MYT) · **Version:** 1.0 · **Status:** Draft for review. No remediation authorised or started.

**Goal:** Keep the portal available, restore reliable incident notification, establish whether credit decisions can be evidenced, and enable scoring only against an approved methodology. Verify each change independently and preserve a working rollback path.

**Next decision:** Approve **Phase 0A only**, a read-only assessment. Its output is a prioritised report and proposed change sets, not an automatic instruction to execute them. Previous deployment approval does not extend to this plan.

## Decisions required before execution

| ID | Question | Proposed default until decided | Decision owner / deadline |
|---|---|---|---|
| D1 | Is Credit in live lending, pilot, demonstration or UAT use? | Do not certify live decisions. If live exposure is possible, escalate immediately to Credit Risk and Compliance; do not wait for storage work. | Business owner, before triage |
| D2 | Which affected applications are real, test, mixed or unknown? | Treat unknown records as real and retain all evidence. Never infer disposability from a name or environment. | Credit Operations and Compliance, before disposition |
| D3 | Which methodology, factors, weights, thresholds, product scopes, authority matrix and effective date have formal approval? | Prepare one canonical inactive draft only. Do not substitute seed defaults for policy. | Credit Risk, before activation |
| D4 | Which monitored mailbox receives alerts, who acknowledges them, and who covers missed responses? | Nominate one distribution address reaching IT Operations, Credit Risk and Compliance. Use an agreed manual escalation channel until receipt is proven. | Operations and Compliance, before any test send |
| D5 | Optimise or resize the host? What cost, downtime and retention limits apply? | Measure first. Approve cleanup by item and resizing separately. | Infrastructure owner, before cleanup or resize |

Assign named executors, a separate reviewer, target dates and a maintenance window in the change record. These roles are proposals, not recorded approvals.

## Deployment baseline and evidence limits

The following observations come from the **20 December deployment**, not a new production inspection. Reconfirm them before acting.

- Release `d2cdb933a21ce4e94495de3babe18a5477346bed`, branch `dev2.0`, repository `cgt-tech-admin/citadel-cwc-portal-new`. [CI](https://github.com/cgt-tech-admin/citadel-cwc-portal-new/actions/runs/50637664481) and [Production Images](https://github.com/cgt-tech-admin/citadel-cwc-portal-new/actions/runs/50637664512) passed. Both running images matched the publisher. Host checkout `996232b3` was older and had local files.
- Backend digest `sha256:5d6bc0bed2627bf95fc2be90ea61053b8a8cd1c1758b94084b5bd60f352a69be`; frontend digest `sha256:a263a0b0cb33886890e07b18195e08c14394a1e85e1ffa73f06ca13640f28c46`. Both services retained a `rollback-pre-d2cdb933-20261220` tag for the preceding release. For future work, preserve the **then-current** running pair as well.
- Public site, `/health`, `/health/live` and `/health/ready` returned HTTP 200. Login rendered; unauthenticated request detail returned 401. All seven containers ran, database, Redis and ClamAV were healthy, 15 jobs initialised and 17 migrations were current. Startup is not proof that jobs completed. Authenticated workflow screens still need production confirmation.
- The restricted deployment backup passed checksum, archive and isolated PostgreSQL restore checks. Sample counts matched: 56 users, 79 requests, 109 request approvals and 316 workflow history rows. These are not credit application counts or proof of audit integrity.
- The service was available, but Credit reported blocking configuration errors. Audit failures and failed notification predated deployment. Their exact causes and business impact remain to be established. Do not use portal readiness as a Credit go-live decision.

## Issue register

All items start **Open**. P1 requires incident or business-readiness review; P2 requires a controlled corrective change; P3 is planned maintenance. Escalate any confirmed unauthorised access, loss of evidence, imminent storage exhaustion or live lending exposure immediately.

| ID | Priority / risk | Observation and impact | Lead | Phase | Closure evidence |
|---|---|---|---|---|---|
| P01 | P1 / Critical | 12 applications failed strict audit checks; decision evidence is uncertain | Compliance + Credit Engineering | 3 | Per-case disposition, strict results and protected-action tests |
| P02 | P1 / Critical | No effective active scorecard version; scoring unavailable | Credit Risk | 4 | Approved, unambiguous runtime selection |
| P03 | P1 / Critical | No effective active rating bands; scoring blocked | Credit Risk | 4 | Complete effective set and boundary tests |
| P04 | P1 / High | Critical audit email not delivered | Operations | 2 | Provider, receipt, acknowledgement and scheduled evidence |
| P05 | P2 / High | Root disk 87% used; limited deployment headroom | Infrastructure | 1 | Actual free space, retention and monitoring proof |
| P06 | P2 / Medium | In-memory rate limits reset on restart | Platform Engineering | 5A | Counter persistence, isolation and failure tests |
| P07 | P2 / High | Tenant-scope warnings; exposure not established | Security + Backend | 5B | Classified callers and cross-tenant denial tests |
| P08 | P3 / Low | Deprecated Nginx HTTP/2 syntax | Infrastructure | 6A | Clean syntax test and virtual-host smoke checks |
| P09 | P3 / Medium | Host checkout differs from runtime; registry access previously failed | Release Engineering | 6B | Reproducible release manifest and rollback rehearsal |
| P10 | P3 / Medium | Three standalone frontend TypeScript errors despite passing Vite build | Frontend Engineering | 6C | Clean typecheck enforced in CI |

## Sequence, approvals and safety rules

1. **Assess first.** Phase 0A covers every issue. Return a report for review and stop. Preserve time-sensitive evidence before any cleanup. A human incident escalation must not depend on a working email integration.
2. **Prepare recovery.** Phase 0B is separately authorised. After review, storage, notification repair and audit investigation can proceed independently. Start P01 and P04 promptly; storage work must not delay them. Scoring inventory and offline testing can run alongside investigation, but activation and live use are separate decisions.
3. **Separate changes.** Require explicit scope for backup/restore, infrastructure removal, email testing, production configuration, code release, historical disposition, business activation and live test transactions. Plan approval alone grants none of these. Never combine data repair with a deployment.
4. **Stop on uncertainty.** Wrong environment, stale snapshot, unexpected records or files, failed recovery proof, unknown dependencies, ambiguous policy, failed tests, missing approval or unexplained side effects block the affected step. Preserve evidence and ask for review. Do not widen an approved scope automatically.
5. **Protect information.** Use authorised identities and read-only transactions for discovery. Keep raw logs, backup archives, identifiers and customer evidence in restricted storage, not Git. Use pseudonymous case references and aggregated counts in reports. Never copy secrets or credentials into evidence.

## Phase 0 — Baseline, recovery and first review

### 0A. Read-only assessment — first proposed scope

- [ ] Confirm the intended environment, runtime image pair, registry publisher, host checkout, modified/untracked paths, Compose inputs and effective non-secret settings. Compare production against the relevant release and local configuration by business key, not environment-specific IDs.
- [ ] Record internal and external health, TLS, service uptime, restarts, memory pressure, CPU, swap, disk, inodes, Docker usage, workers, scheduled results and sanitised error counts. Label the observation window and timezone.
- [ ] Confirm database identity, migration status, live credit application states, affected audit population, first reported failures, open signals and any affected approvals, bookings or disbursements. Do not invoke the full retention job: it can create warning records and send email.
- [ ] Inventory production scoring configuration, factor and weight sources, effective windows, policy dependencies, approval authorities and product coverage. Compare with prior approved specifications and inactive drafts; do not import local data.
- [ ] Assess alert routing, provider status, tenant warning callers, rate-limit storage, server-specific proxy changes and deployment drift. Do not test-send, restart, prune, publish, seed, migrate or change flags.
- [ ] Produce a report for P01–P10 separating confirmed facts, hypotheses, unknowns, configuration-only work, code fixes, historical cases, cleanup candidates and decisions. Include proposed owners, urgency, affected counts, exact change scope and rollback for each item.

**Exit:** Independent reviewer accepts the inventory or identifies missing evidence. Stop here for the next approval. An unexplained failure remains open.

### 0B. Recovery gate — repeat before each relevant production change

- [ ] Confirm the change ticket, operator, reviewer, target, expected counts, maintenance window, affected users and rollback trigger. Recheck prerequisites immediately before applying.
- [ ] Take a fresh access-restricted custom PostgreSQL backup. Verify nonzero size, checksum and archive listing. Restore to a unique isolated database with no outbound notification workers. Compare database identity, representative counts and change-specific records against the source snapshot. Retain evidence; remove only approved disposable resources.
- [ ] Preserve runtime image IDs and rollback tags, server-local files, proxy configuration and approved configuration snapshots. Confirm provider snapshot and recovery options before resizing. Confirm enough storage for the change and rollback.
- [ ] Prepare a dry run listing exact targets, expected changes, exclusions and no-op behaviour. Have a second person review it. Abort on drift or failed prerequisites.

**Exit:** Verified recovery proof and a reviewed, bounded change set. A database restore is never an automatic application rollback. No production reset, blanket seed, schema push, destructive sync or unreviewed backfill.

## Phase 1 — Storage and resource capacity (P05)

**Baseline:** 48 GB disk, 41 GB used, 6.6 GB free, 87% utilisation; 1,967 MB RAM, 747 MB available, 1,090 MB swap used. These are snapshots, not capacity trends.

- [ ] Inspect filesystem and inode usage, Docker shared layers and cache, stopped containers, database and Redis persistence, uploads, backup archives, application/Nginx logs and journal retention. Do not add overlapping Docker estimates together.
- [ ] Classify each candidate by exact ID, age, owner, references, size, retention requirement and recovery source. Protect running images, previous release and an additional known-good rollback set. Preserve all database/Redis volumes, uploads, audit evidence and backups subject to retention.
- [ ] Obtain approval for aged unused build cache first. Measure actual reclaimed space and service health. If insufficient, submit an explicit obsolete-image list for separate approval. Never use blanket system, image or volume pruning.
- [ ] Review rotation by size and age and agree warning/critical thresholds and owners. Measure peaks during imports, PDF generation, scans and releases. Compare optimisation with a separately costed 4 GB RAM, 2 vCPU, 80–100 GB option; verify current CPU count first.

**Exit:** Prefer below 75% disk utilisation with adequate deployment and rollback space. If not achievable safely, document the remaining deficit and request capacity approval. Verify retained images, mounts, service health and restart counts. Cache removal is irreversible; stop rather than delete further assets. Restore prior rotation settings if needed.

## Phase 2 — Audit alert delivery (P04)

**Inspect:** `docker-compose.prod.yml:89`, `backend/src/credit/jobs/auditRetention.job.ts:169–187`, `backend/src/credit/jobs/__tests__/auditRetention.job.test.ts`, `backend/src/services/email.service.ts`.

- [ ] Confirm D4 and assign manual incident coverage. Check whether the failure is missing/invalid recipient configuration, injection into the running backend, provider rejection, sender verification or mailbox delivery. Compose already forwards `AUDIT_ALERT_EMAIL`; confirm runtime state without printing its value.
- [ ] In isolation test missing/invalid destination, broken-chain and job-failure messages, provider rejection, delivery telemetry and duplicate handling. Use a test transport. Keep customer identifiers out of notifications.
- [ ] After approval and recovery checks, set one monitored distribution address through the authorised configuration mechanism. If required, recreate only the backend, supplying both current pinned image references. Verify the running pair and readiness.
- [ ] Send one separately approved, clearly labelled test. Record provider acceptance, actual receipt, acknowledgement, owner and times. Confirm the next scheduled check completes and observe its delivery outcome when applicable. Do not manufacture a production failure to trigger mail.

**Exit:** A monitored route is proven end to end; a provider response alone is insufficient. If it fails, restore prior settings and keep manual escalation active. Optional later Admin Console work: last check, last successful alert, failed delivery count, incidents, owner and acknowledgement.

## Phase 3 — Credit audit integrity (P01)

**Inspect:** `backend/src/credit/jobs/auditRetention.job.ts:61–131`, `backend/src/credit/services/auditChain.service.ts`, `backend/src/credit/services/__tests__/auditChain.test.ts`, `backend/src/credit/services/__tests__/auditChainVersion3.test.ts`.

- [ ] Open a restricted case register. Reconcile the 12 reported applications against the current affected set, including new and no-longer-reported cases. Capture pseudonym, creation date, business state, event count, first failing event reference, release context, open warning status, decision exposure and D2 classification.
- [ ] Compare strict results from the approved snapshot with the source. Keep any legacy compatibility assessment diagnostic only. The [October assessment](../superpowers/plans/2026-10-24-production-health-remediation.md) reported 13 events across 12 applications; do not assume the same membership or root cause today. Failed verification alone does not establish tampering.
- [ ] Reconcile each case with independent status history, approvals, committee decisions, assessment and score snapshots, documents, activity, trusted backups, booking and disbursement evidence. Record conflicts and evidence gaps rather than inferring a decision.
- [ ] If a writer defect is confirmed, reproduce it in isolation, add failing regression tests, correct the responsible operation, and verify concurrent operations, rollback, new-event integrity and protected-action refusal. Distinguish prevention of new failures from historical resolution.
- [ ] Have Credit Risk and Compliance review each proposed disposition independently. Retain original evidence, warnings and strict pre-disbursement checks. No deletion, resealing, rewritten history, skipped verification or automatic warning closure.

| Classification | Required disposition |
|---|---|
| Historical compatibility | Record evidence and limitations; a diagnostic match is not a strict pass. |
| Confirmed software defect | Correct prospective writes and record the historical incident separately. |
| Missing evidence | Seek independent trusted copies; any recovery requires a separate reviewed proposal and rehearsal. |
| Confirmed demonstration data | Refer to an approved retention review. No deletion is authorised by classification. |
| Unexplained discrepancy | Escalate to Compliance and Security; maintain restrictions and an investigation owner. |

**Exit:** Every original and newly detected case has evidence, owner and disposition or escalation. Report strict failures separately from cases reviewed. P01 remains open wherever integrity is unproven. Roll back defective code to the verified image pair; never roll back business records to silence the incident.

## Phase 4 — Governed scoring readiness (P02, P03)

**Inspect:** `backend/src/credit/services/configHealth.service.ts:113–218`, `backend/src/credit/services/ratingBand.service.ts`, `backend/prisma/schema.prisma` and the [credit configuration readiness plan](../superpowers/plans/2026-09-30-credit-production-config-readiness.md).

- [ ] Classify each parent scorecard, version and rating-band set as missing, draft, awaiting approval, inactive, expired, future-dated, invalid, duplicate, ambiguous or applicable. Check effective timestamps, timezone, parent activation and supported products. Zero effective rows does not prove zero stored records.
- [ ] Reconcile application scoring separately from legacy borrower risk. Inventory factor definitions, weights, formula, financial ratios, qualitative criteria, rating categories, policy parameters, required fields/documents, DSR/LTV, product rules, deviations, overrides and approval matrix. Trace each from administration through storage and runtime selection to the UI.
- [ ] Obtain D3 evidence. Reuse the approved methodology where available. Prepare one canonical **inactive** proposal with version, owner, rationale, input sources, effective date and supersession plan. No automatic production draft creation or activation.
- [ ] Validate full score-range coverage, boundary inclusivity, no gaps/overlaps, weight constraints, effective dates and one unambiguous runtime selection. The current health check flags multiple effective parent scorecards and warns on duplicate active versions. Resolve conflicts before rollout; never turn on a static production fallback.
- [ ] Rehearse the matrix below in isolation with independently approved expected results. Compare inputs → calculation → stored snapshot and version → displayed result → rating → approval route → audit evidence. Reload after save; verify denied operations have no side effects.
- [ ] Require independent Credit Risk approval, confirmed incident restrictions, a working escalation path, fresh recovery proof and an exact activation preview. Use the governed administrative lifecycle with authorised roles. If activation is not atomic, keep scoring unavailable until both dependencies are valid. Read back each effective record and run a separately approved controlled smoke test.

| Test group | Required cases |
|---|---|
| Financial quality | Strong, average and high-risk applicants; negative cash flow; excessive debt service; insufficient collateral |
| Input and range validation | Missing mandatory information; each band boundary and adjacent valid scores; invalid gaps and overlaps |
| Governance | Authorised and unauthorised override; deviation requiring escalation; ambiguous and future-dated versions |
| Lifecycle | Updated financials and recalculation; corporate borrower with related parties; historical application retaining its prior scorecard and decision |

**Exit:** Configuration health reports ready, both effective dependencies validate, expected scores and routing agree, and historical snapshots are unchanged. Do not bulk rescore. On mismatch, withdraw the new configuration via the approved lifecycle and return to the prior approved state or leave scoring blocked. Technical readiness is not approval to lend.

## Phase 5 — Security and tenant isolation

### 5A. Redis-backed rate limiting (P06)

**Inspect:** `backend/src/middleware/rateLimitStore.ts`, `backend/src/middleware/rateLimit.middleware.ts`, `backend/src/__tests__/rate-limit-redis.test.ts`, `docker-compose.prod.yml`.

- [ ] Confirm Redis headroom, connectivity, counter expiry, key separation and failure policy. The middleware supports `RATE_LIMIT_REDIS_ENABLED`; the reviewed Compose definition did not explicitly forward it. Verify actual configuration before altering it.
- [ ] Add explicit opt-in wiring if needed. Test independent API, authentication, password reset, upload, export and sensitive credit limits. Verify expected 429 responses, legitimate traffic, SSE behaviour, restart persistence, Redis outage and recovery without touching live counters.
- [ ] After approval, enable on the pinned release, confirm Redis-backed behaviour and monitor error and throttling rates. If legitimate traffic is blocked or counters become unreliable, revert the setting and record the limitations of the fallback.

**Exit:** Limits persist across backend restart, endpoint categories remain isolated, and outage behaviour is tested and monitored. Log silence alone is insufficient.

### 5B. Tenant-scope warnings (P07)

**Inspect:** `backend/src/lib/prisma.ts`, `backend/src/services/requestAccess.service.ts`, `backend/src/__tests__/requestAccess.test.ts` and each caller identified in the warning inventory.

- [ ] Group warnings by model, operation, caller, actor context and frequency. Separate tenant-specific calls, approved system jobs and unexplained cases. A warning is not proof of a leak; confirmed exposure triggers immediate incident handling.
- [ ] Introduce regression fixtures for two isolated tenants. Cover list/detail, read/write, confidential records, reports, dashboards, background jobs and missing context. Assert no cross-tenant data, counts or mutations, including denied calls.
- [ ] Correct each caller with explicit tenant scope or a reviewed system execution context. Exercise strict enforcement in testing first, including the scheduled cycle. Do not enable strict mode globally in production to discover failures.
- [ ] Roll out reviewed fixes in batches. Revert a failing batch without relaxing access policy or exposing records. Stop affected operations if a safe fallback is unavailable.

**Exit:** No unexplained warnings, cross-tenant denial and legitimate access both verified, and required jobs complete. Production strict enforcement requires a separate decision.

## Phase 6 — Infrastructure and release maintenance

### 6A. Nginx HTTP/2 (P08)

- [ ] Compare `nginx/conf.d/default.conf` with the server-local version and inventory all virtual hosts, including the additional hosted domain. Preserve the original configuration and confirm syntax supported by the installed Nginx version.
- [ ] Rehearse the syntax adjustment, run `nginx -t` before any graceful reload and verify HTTPS, HTTP/2 negotiation, certificates, portal, API, SSE, upload handling and other hosts. On regression, restore the prior configuration, validate and reload.

**Exit:** Deprecation removed with no routing or certificate regression. Do not overwrite unrelated server-only changes.

### 6B. Release reproducibility and registry access (P09)

- [ ] Reconcile the host checkout, server-specific scripts and proxy files with the deployed release. Preserve tracked and untracked files. No automatic pull, stash, reset or clean. A checkout change is not needed to prove a running image version.
- [ ] Review `docs/runbooks/production-deployment.md`, `deploy-prebuilt.sh`, `docker-compose.prod.yml` and `.github/workflows/production-images.yml`. Propose a release manifest recording the exact repository, SHA, CI runs, separate immutable digests, prior pair, compatible schema, backup evidence, operator and time.
- [ ] Record registry access ownership and renewal reminders; test read-only access to both pinned manifests before the change window. Do not store credentials in the manifest. Verify both image overrides on every reconciliation and dry-run the ordinary Compose path to rule out accidental downgrade.
- [ ] Rehearse replacement and rollback in isolation. After an approved rollout, compare running image IDs and the public asset checksum with the intended release. After a timeout, inspect actual state before retrying.

**Exit:** A second operator can identify, reproduce and roll back the release without using an outdated checkout or losing configuration. Any checkout alignment is separately approved.

### 6C. Frontend type safety (P10)

- [ ] Reproduce the baseline using `npx tsc --noEmit` from `frontend/`. The previous before/after diagnostic outputs were identical. Reconfirm locations against the current branch.
- [ ] Trace the forecast category contract at `frontend/pages/CrmOpportunities.tsx:413`; correct the value type and test selection, save and reload.
- [ ] Reconcile required props in `frontend/src/components/agent-dashboard/__tests__/DashboardWidgets.test.tsx:68` with the real component. Keep meaningful assertions.
- [ ] Trace the reachable application/facilities branch at `frontend/src/components/credit/detail/ApplicationPartiesWorkspace.tsx:75` and test both intended views. Do not suppress diagnostics or widen types to hide a mismatch.
- [ ] Run standalone typecheck, frontend tests and Vite build. Add a mandatory frontend typecheck to `.github/workflows/ci.yml` and confirm the aggregate gate depends on it.

**Exit:** Zero frontend TypeScript errors, tests and build pass, and CI rejects a known type failure in an isolated rehearsal. Revert only the offending change if needed; record any deferred CI gate explicitly.

## Phase 7 — Acceptance, monitoring and sign-off

Run regression suites against isolated fixtures first. Never run broad Jest suites against production or a shared development database. Before code changes, reproduce the defect in a failing test; implement the smallest correction, rerun focused tests and then run the full applicable gates.

| Area | Verification and evidence |
|---|---|
| Backend | From `backend/`: `npm run lint`, `npm run build`, and `npm test -- --forceExit` using the disposable CI database and Redis. Record passes, skips, warnings and failures separately. |
| Focused coverage | Audit retention, audit chain, configuration health, rating-band lifecycle/governance/RBAC, rate-limit Redis and request access. Check the service and actual API/UI paths, not just helpers. |
| Frontend | From `frontend/`: `npx tsc --noEmit`, `npm test`, `npm run build`. Verify desktop/mobile, keyboard, refresh and visible status labels. |
| Identity and isolation | Login, logout, session expiry, MFA, permissions, cross-tenant and confidential access, allowed and denied users. |
| Service desks | IT create/assign/progress/close; HR executive choices and hiring; Finance CEO/CFO/Group DCEO, payment and closure; no invented tracker milestones. |
| Workflow release | With a legitimate authorised session, compare current evidence for FINANCE-00029 and FINANCE-00031 against the rendered journey. At prior sampling: partial CFO-pending and closed respectively. Recheck live state; do not force old expectations or alter requests. |
| CRM and documents | Leads, clients, opportunities, upload, scan, download and access denial. |
| Credit | Creation, assessment, calculation, bands, authority, deviation, overrides, protected decisions, historical snapshot preservation and independent incident disposition. |
| Operations | Internal/public health, TLS, readiness, latency, 5xx, restarts/OOM, storage trend, queues, scheduled completion, in-app notifications, SSE, email receipt and acknowledgement. |
| Recovery | Verified isolated restore and prior-image rehearsal; configuration rollback and preservation of current business data. |

- [ ] Use production read-only smoke checks by default. Live transactions, test email and changes to real applications require separately approved scope. No impersonation or bypass of authentication.
- [ ] Compare immediately after rollout, after stabilisation and after the next scheduled audit cycle. Define acceptable latency, errors, capacity and notification response thresholds with Operations before applying changes. Escalate missed checks, not just detected failures.
- [ ] Stop rollout on wrong digest, failed readiness, new access exposure, unexplained data change, misrouted decisions or failed integrity controls. Return to the verified application/configuration state where safe, recheck health and retain evidence. Do not automatically restore the database.
- [ ] Issue separate verdicts for portal availability, scoring readiness, historical integrity, alert delivery, tenant isolation and recovery. Record exceptions with owners, restrictions and review dates. Never label unresolved cases as passed.

## Evidence and handover template

Maintain one entry per issue and a restricted attachment per affected application. Use `Open → Assessed → Approved → Rehearsed → Applied → Verified → Closed`; use `Blocked`, `Escalated` or `Deferred` with a reason when appropriate. A technical fix does not close a compliance incident.

| Field | Required entry |
|---|---|
| Identity | Issue ID, environment, timestamp/timezone, executor, independent reviewer, change reference |
| Diagnosis | Observed behaviour, evidence reference, confirmed cause or remaining hypotheses, affected count, business impact |
| Decision | Approved exact scope, exclusions, policy version, named approver, maintenance window, next review |
| Recovery | Backup verification reference, prior digests/settings, rollback trigger, rehearsal result |
| Execution | Dry-run versus actual counts, release identifiers, relevant tests and deployed readback |
| Closure | Residual risk, restrictions, notification acknowledgement, owner, sign-off and date |

**Final decision:** Operations signs service health and recovery; Security signs tenant and access controls; Credit Risk signs methodology and controlled scoring results; Compliance signs each historical disposition. The business owner decides live Credit use only after reviewing all four. Unresolved strict failures remain visible and affected decisions remain protected.

## Related records

- [Production deployment runbook](../runbooks/production-deployment.md)
- [Credit production configuration readiness](../superpowers/plans/2026-09-30-credit-production-config-readiness.md)
- [Prior production health assessment](../superpowers/plans/2026-10-24-production-health-remediation.md)
- [Audit release candidate and diagnostic-only decision](../superpowers/plans/2026-10-25-audit-health-release-candidate.md)
- [Workflow journey implementation and earlier verification](../superpowers/plans/2026-11-17-workflow-progress-tracker-revamp.md)

These records provide context, not new authority to change production. Where older procedures conflict with the recovery and approval requirements above, stop for review.
