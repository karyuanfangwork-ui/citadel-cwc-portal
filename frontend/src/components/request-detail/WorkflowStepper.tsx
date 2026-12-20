import React, { useState, useMemo } from 'react';
import { getSlaDisplayDueMs } from './slaDisplay';
import { getRequestStatusLabel } from '../../utils/requestStatusLabels';
import type { WorkflowJourney } from '../request/useRequestDetail';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface WorkflowStepperProps {
  workflowJourney?: WorkflowJourney;
  request: {
    id: string;
    status: string;
    slaDueAt?: string | null;
    slaPausedAt?: string | null;
    slaPauseDurationMs?: number | bigint | null;
    createdAt: string;
    resolvedAt?: string | null;
  };
  workflowSteps?: { step: string; label: string; order: number; isFinal?: boolean }[];
  approvals?: {
    id: string;
    approverId: string;
    approverType: string;
    status: string;
    comments: string | null;
    createdAt: string;
    updatedAt: string;
    approver: { id: string; firstName: string; lastName: string; email: string };
    entity: { id: string; name: string; code: string } | null;
  }[];
}

type StepState = 'completed' | 'current' | 'rejected' | 'cancelled' | 'terminal';

interface StepItem {
  step: string;
  eventKey: string;
  label: string;
  order: number;
  state: StepState;
  createdAt?: string;
  source?: string;
  fromStatus?: string | null;
}

const formatRemaining = (ms: number): string => {
  const abs = Math.abs(ms);
  const hours = Math.floor(abs / 3_600_000);
  const minutes = Math.floor((abs % 3_600_000) / 60_000);
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    return `${days}d ${hours % 24}h`;
  }
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
};

// Compatibility fallback for requests with no matching compiled workflow step.
const TERMINAL_STATUSES = new Set([
  'COMPLETED', 'RESOLVED', 'REJECTED', 'CANCELLED', 'APPROVED',
  'TICKET_CLOSED_FIN', 'REIMBURSEMENT_CLOSED', 'PAYMENT_COMPLETED',
  'CHARGEBACK_COMPLETED', 'ONBOARDING_COMPLETED', 'OFFBOARDING_COMPLETED',
  'CFO_REJECTED_FIN', 'CEO_REJECTED_FIN', 'CFO_REJECTED_IT', 'MANAGER_REJECTED_IT', 'VP_REJECTED_IT', 'LOA_REJECTED',
  'CEO_REJECTED', 'CEO_REJECTED_IT', 'CTO_REJECTED_IT',
  'FINANCE_HEAD_REJECTED', 'MANAGER_REJECTED_FIN', 'GROUP_DCEO_REJECTED',
  'FROM_ENTITY_REJECTED', 'TO_ENTITY_REJECTED', 'CANDIDATE_REJECTED_INTERVIEW',
]);

// Rejected statuses — terminal but ended in rejection (show red "Rejected" badge)
const REJECTED_STATUSES = new Set([
  'REJECTED', 'CFO_REJECTED_FIN', 'CEO_REJECTED_FIN', 'CFO_REJECTED_IT', 'MANAGER_REJECTED_IT', 'VP_REJECTED_IT', 'LOA_REJECTED',
  'CEO_REJECTED', 'CEO_REJECTED_IT', 'CTO_REJECTED_IT',
  'FINANCE_HEAD_REJECTED', 'MANAGER_REJECTED_FIN', 'GROUP_DCEO_REJECTED',
  'FROM_ENTITY_REJECTED', 'TO_ENTITY_REJECTED', 'CANDIDATE_REJECTED_INTERVIEW',
]);

export function buildJourneySteps(
  journey: WorkflowJourney | undefined,
  status: string,
  createdAt?: string,
  currentStep?: NonNullable<WorkflowStepperProps['workflowSteps']>[number],
): StepItem[] {
  const visited: StepItem[] = [];
  const addVisit = (step: string, eventKey: string, time?: string, source?: string, fromStatus?: string | null) => {
    visited.push({
      step, eventKey, order: visited.length, createdAt: time, source, fromStatus,
      label: getRequestStatusLabel(step),
      state: REJECTED_STATUSES.has(step) ? 'rejected' : step === 'CANCELLED' ? 'cancelled' : 'completed',
    });
  };
  if (journey?.initialStatus) addVisit(journey.initialStatus, 'initial', createdAt);
  const seen = new Set<string>();
  for (const event of [...(journey?.events ?? [])].sort((a, b) => a.requestVersion - b.requestVersion || a.createdAt.localeCompare(b.createdAt))) {
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    addVisit(event.toStatus, event.id, event.createdAt, event.source, event.fromStatus);
  }
  if (visited.at(-1)?.step !== status) addVisit(status, 'current');
  const last = visited[visited.length - 1];
  // Only the current visit uses today's graph. Reopened visits retain their historical labels.
  if (currentStep?.label) last.label = currentStep.label;
  if (!(currentStep?.isFinal ?? TERMINAL_STATUSES.has(status))) last.state = 'current';
  else if (last.state === 'completed') last.state = 'terminal';
  return visited;
}

const markers = {
  completed: ['check', 'bg-emerald-700'],
  rejected: ['cancel', 'bg-red-700'],
  cancelled: ['block', 'bg-gray-600'],
  terminal: ['flag', 'bg-blue-800'],
  current: ['radio_button_checked', 'bg-blue-700'],
};

const WorkflowStepper: React.FC<WorkflowStepperProps> = ({ request, workflowSteps, workflowJourney }) => {
  const [expanded, setExpanded] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const listId = React.useId();
  const currentStep = workflowSteps?.find(item => item.step === request.status);
  const steps = useMemo(() => buildJourneySteps(workflowJourney, request.status, request.createdAt, currentStep),
    [workflowJourney, request.status, request.createdAt, currentStep]);
  const outcome = steps[steps.length - 1];
  const workflowDone = outcome.state !== 'current';
  const workflowRejected = outcome.state === 'rejected';
  const workflowCancelled = outcome.state === 'cancelled';
  const collapsible = steps.length > 5;
  const visibleSteps = collapsible && !expanded ? steps.slice(-3) : steps;
  const isPaused = !!request.slaPausedAt && !request.resolvedAt && !workflowDone;
  const nowMs = Date.now();
  const displayDueMs = getSlaDisplayDueMs(request.slaDueAt, isPaused ? request.slaPausedAt : null, nowMs);
  const slaDueMs = displayDueMs === null ? null : displayDueMs - nowMs;
  const isBreached = !isPaused && slaDueMs !== null && slaDueMs < 0 && !request.resolvedAt && !workflowDone;
  // -------------------------------------------------------------------------
  // Shared: header with title + badge
  // -------------------------------------------------------------------------
  const renderHeader = () => (
    <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
      <div className="flex items-center gap-2">
        <span className="material-symbols-outlined text-base text-gray-500" aria-hidden="true">timeline</span>
        <span className="text-xs font-semibold uppercase tracking-wider text-gray-600">Workflow</span>
      </div>
      {/* Workflow completed / rejected badge */}
      {workflowDone && workflowRejected ? (
        <div className="flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-red-50 text-red-700">
          <span className="material-symbols-outlined text-sm" aria-hidden="true">cancel</span>
          Rejected
        </div>
      ) : workflowDone && workflowCancelled ? (
        <div className="flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-gray-100 text-gray-700">
          <span className="material-symbols-outlined text-sm" aria-hidden="true">block</span>
          {outcome.label}
        </div>
      ) : workflowDone ? (
        <div className="flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700">
          <span className="material-symbols-outlined text-sm" aria-hidden="true">check_circle</span>
          {outcome.label}
        </div>
      ) : slaDueMs !== null && !request.resolvedAt && !workflowDone ? (
        <div className={`flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full ${
          isBreached
            ? 'bg-red-50 text-red-700'
            : isPaused
              ? 'bg-gray-100 text-gray-600'
              : slaDueMs < 3_600_000 * 2
                ? 'bg-amber-50 text-amber-700'
                : 'bg-emerald-50 text-emerald-700'
        }`}>
          <span className="material-symbols-outlined text-sm" aria-hidden="true">
            {isPaused ? 'pause_circle' : isBreached ? 'error' : 'schedule'}
          </span>
          {isPaused
            ? `Paused — ${formatRemaining(slaDueMs)} remaining`
            : isBreached
              ? `Breached by ${formatRemaining(slaDueMs)}`
              : `${formatRemaining(slaDueMs)} remaining`
          }
        </div>
      ) : null}
    </div>
  );

  return (
    <div className="min-w-0 bg-white border border-gray-100 rounded-xl px-4 py-3 [overflow-wrap:anywhere]">
      {renderHeader()}
      {workflowJourney?.completeness !== 'complete' && (
        <p role="status" className="mb-3 text-xs text-amber-800 bg-amber-50 rounded-md px-3 py-2">
          {workflowJourney?.completeness === 'partial' ? 'History incomplete — only verified journey events are shown.' : 'Earlier journey unavailable — showing the current verified status only.'}
        </p>
      )}
      {collapsible && (
        <button type="button" aria-controls={listId} aria-expanded={expanded}
          className="mb-3 py-1 text-xs font-semibold text-blue-800 focus-visible:outline-2"
          onClick={() => { setDetail(null); setExpanded(!expanded); }}>
          {expanded ? 'Show less' : `Show ${steps.length - 3} earlier steps`}
        </button>
      )}
      <ol id={listId} role="list" aria-label="Request workflow journey"
        className={visibleSteps.length <= 3 ? 'grid gap-3 md:grid-cols-3' : 'space-y-3'}>
        {visibleSteps.map(step => {
          const [icon, color] = markers[step.state];
          const open = detail === step.eventKey;
          return (
            <li key={step.eventKey} className="min-w-0" aria-current={step.state === 'current' ? 'step' : undefined}>
              <button type="button" aria-expanded={open}
                aria-label={`Step ${step.order + 1}: ${step.label} — ${step.state}`}
                className="flex w-full items-start gap-2 text-left rounded focus-visible:outline-2 focus-visible:outline-blue-700"
                onClick={() => setDetail(open ? null : step.eventKey)}
                onKeyDown={event => {
                  if (open && event.key === 'Escape') { event.preventDefault(); setDetail(null); }
                }}>
                <span aria-hidden="true" className={`material-symbols-outlined flex shrink-0 items-center justify-center size-6 rounded-full text-white text-sm leading-none ${color}`}>{icon}</span>
                <span className="min-w-0 text-sm font-semibold text-gray-800">{step.label}</span>
              </button>
              {step.createdAt && <time dateTime={step.createdAt} className="block ml-8 text-xs text-gray-600">{new Date(step.createdAt).toLocaleString()}</time>}
              {step.source === 'workflow_version_publish_remap' && <span className="block ml-8 text-xs text-gray-600">Workflow updated</span>}
              {open && <p className="ml-8 mt-1 text-xs text-gray-700">
                {step.fromStatus ? `From: ${getRequestStatusLabel(step.fromStatus)}` : step.eventKey === 'initial' ? 'Request created' : 'Current request status'}
              </p>}
            </li>
          );
        })}
      </ol>
    </div>
  );
};

export default WorkflowStepper;