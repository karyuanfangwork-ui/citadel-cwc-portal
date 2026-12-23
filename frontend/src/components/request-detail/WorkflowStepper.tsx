import React, { useState, useMemo } from 'react';
import { formatRequestDate } from '../../utils/requestDate';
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

export function isWorkflowTerminal(status: string, isFinal?: boolean) {
  return isFinal ?? TERMINAL_STATUSES.has(status);
}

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
  if (!isWorkflowTerminal(status, currentStep?.isFinal)) last.state = 'current';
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
  const collapsible = steps.length > 5;
  const visibleSteps = collapsible && !expanded ? steps.slice(-3) : steps;

  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <h2 className="mb-3 text-sm font-semibold text-gray-900">Workflow</h2>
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
        className="space-y-3">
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
                {step === steps.at(-1) && (
                  <span className="ml-auto shrink-0 text-xs font-semibold text-gray-600">
                    {step.state === 'current' ? 'Current' : 'Outcome'}
                  </span>
                )}
              </button>
              {step.createdAt && <time dateTime={step.createdAt} className="block ml-8 text-xs text-gray-600">{formatRequestDate(step.createdAt)}</time>}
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
