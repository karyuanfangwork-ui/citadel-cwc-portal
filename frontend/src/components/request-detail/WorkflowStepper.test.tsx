import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { buildJourneySteps } from './WorkflowStepper';
import WorkflowStepper from './WorkflowStepper';

describe('buildJourneySteps', () => {
  const event = (id: string, toStatus: string, requestVersion: number) => ({ id, fromStatus: null, toStatus, requestVersion, createdAt: '2026-01-01T00:00:00Z', source: 'workflow' });

  const request = { id: 'fixture', createdAt: '2026-01-01T00:00:00Z', slaDueAt: '2026-01-02T00:00:00Z', slaPausedAt: '2026-01-01T23:00:00Z' };

  it.each(['CEO_REJECTED', 'CEO_REJECTED_FIN', 'CFO_REJECTED_FIN', 'GROUP_DCEO_REJECTED', 'CEO_REJECTED_IT', 'CTO_REJECTED_IT', 'CFO_REJECTED_IT', 'VP_REJECTED_IT'])('preserves %s with no graph or legacy history', status => {
    render(<WorkflowStepper request={{ ...request, status }} />);
    expect(screen.getByRole('status')).toHaveTextContent('Earlier journey unavailable');
    expect(screen.getAllByRole('button', { name: /— rejected/ }).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Paused|Breached/)).toBeNull();
  });

  it('respects a non-final HR completed stage and a configured IT final stage', () => {
    const { rerender } = render(<WorkflowStepper request={{ ...request, status: 'COMPLETED' }} workflowSteps={[{ step: 'COMPLETED', label: 'Completed', order: 2, isFinal: false }]} />);
    expect(screen.getByRole('button', { name: /Completed — current/ })).toBeVisible();
    expect(screen.queryByText(/Paused|remaining|Breached/)).toBeNull();
    rerender(<WorkflowStepper request={{ ...request, status: 'IT_ARCHIVED' }} workflowSteps={[{ step: 'IT_ARCHIVED', label: 'Archived', order: 3, isFinal: true }]} />);
    expect(screen.queryByText(/Paused|Breached/)).toBeNull();
    expect(screen.getAllByRole('button', { name: /Archived — terminal/ }).length).toBeGreaterThan(0);
  });

  it.each([
    ['HR', ['SUBMITTED', 'PENDING_CEO_APPROVAL', 'CEO_APPROVED', 'JOB_POSTED'], 'GROUP_DCEO_APPROVED'],
    ['IT', ['SUBMITTED', 'IN_REVIEW', 'RESOLVED'], 'IN_PROGRESS'],
  ] as const)('renders only the recorded %s path, without alternate stages', (_, path, skipped) => {
    const events = path.slice(1).map((status, index) => ({ ...event(String(index), status, index + 2), fromStatus: path[index] }));
    const steps = buildJourneySteps({ completeness: 'complete', initialStatus: path[0], events }, path[path.length - 1]);
    expect(steps.map(step => step.step)).toEqual(path);
    expect(steps.map(step => step.step)).not.toContain(skipped);
    expect(steps.at(-1)?.state).toBe(path.at(-1) === 'RESOLVED' ? 'terminal' : 'current');
  });

  it('does not insert a confirmation decision on direct Finance close', () => {
    const steps = buildJourneySteps({ completeness: 'complete', initialStatus: 'AWAITING_PAYMENT_CONFIRMATION', events: [event('close', 'TICKET_CLOSED_FIN', 2)] }, 'TICKET_CLOSED_FIN');
    expect(steps.map(step => step.label)).toEqual(['Awaiting Payment Confirmation', 'Closed']);
  });

  it.each([6, 12, 500])('keeps the latest visit visible and supports repeated expansion at %i events', count => {
    const events = Array.from({ length: count }, (_, i) => event(String(i), i % 2 ? 'RESOLVED' : 'IN_PROGRESS', i + 2));
    render(<WorkflowStepper request={{ ...request, status: 'RESOLVED' }} workflowJourney={{ completeness: 'partial', initialStatus: null, events }} />);
    const toggle = screen.getByRole('button', { name: /earlier steps/i });
    toggle.focus();
    expect(screen.getAllByRole('button', { name: /— terminal/ })).toHaveLength(1);
    fireEvent.click(toggle);
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('listitem')).toHaveLength(count);
    expect(screen.getAllByRole('button', { name: /— terminal/ })).toHaveLength(1);
    fireEvent.click(toggle);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('uses only verified history and current status, retaining repeated visits', () => {
    const steps = buildJourneySteps({ completeness: 'partial', initialStatus: 'SUBMITTED', events: [event('a', 'PENDING_CEO_APPROVAL_FIN', 1), event('b', 'PENDING_CEO_APPROVAL_FIN', 2)] }, 'PENDING_CFO_APPROVAL_FIN');
    expect(steps.map(step => step.step)).toEqual(['SUBMITTED', 'PENDING_CEO_APPROVAL_FIN', 'PENDING_CEO_APPROVAL_FIN', 'PENDING_CFO_APPROVAL_FIN']);
    expect(steps.at(-1)?.state).toBe('current');
  });

  it('does not mark configured but unvisited branches complete', () => {
    const steps = buildJourneySteps({ completeness: 'complete', initialStatus: 'SUBMITTED', events: [event('a', 'PENDING_CFO_APPROVAL_FIN', 1)] }, 'PAYMENT_COMPLETED');
    expect(steps.map(step => step.step)).not.toContain('CFO_REJECTED_FIN');
    expect(steps.find(step => step.step === 'PAYMENT_COMPLETED')?.state).toBe('terminal');
  });

  it('shows only current status if journey history is unavailable', () => {
    expect(buildJourneySteps({ completeness: 'unknown', initialStatus: null, events: [] }, 'PENDING_CFO_APPROVAL_FIN').map(step => step.step)).toEqual(['PENDING_CFO_APPROVAL_FIN']);
  });

  it('keeps a recorded rejection red when the request later reaches another outcome', () => {
    const steps = buildJourneySteps({
      completeness: 'partial',
      initialStatus: 'PENDING_CEO_APPROVAL_FIN',
      events: [event('reject', 'CEO_REJECTED_FIN', 2), event('recover', 'PENDING_CFO_APPROVAL_FIN', 3)],
    }, 'PENDING_CFO_APPROVAL_FIN');
    expect(steps.find(step => step.step === 'CEO_REJECTED_FIN')?.state).toBe('rejected');
    expect(steps.at(-1)?.state).toBe('current');
  });

  it('distinguishes cancellation from successful completion', () => {
    const cancelled = buildJourneySteps({ completeness: 'complete', initialStatus: 'SUBMITTED', events: [event('cancel', 'CANCELLED', 2)] }, 'CANCELLED');
    expect(cancelled.at(-1)?.state).toBe('cancelled');
  });

  it('preserves repeated visits in a reopened journey', () => {
    const steps = buildJourneySteps({
      completeness: 'complete',
      initialStatus: 'SUBMITTED',
      events: [
        event('start', 'IN_PROGRESS', 2),
        event('resolve', 'RESOLVED', 3),
        event('reopen', 'IN_PROGRESS', 4),
      ],
    }, 'IN_PROGRESS');

    expect(steps.map(step => step.step)).toEqual(['SUBMITTED', 'IN_PROGRESS', 'RESOLVED', 'IN_PROGRESS']);
    expect(steps.at(-1)?.state).toBe('current');
  });

  it('deduplicates the same event ID without collapsing distinct visits', () => {
    const steps = buildJourneySteps({
      completeness: 'partial',
      initialStatus: 'SUBMITTED',
      events: [event('same-event', 'IN_PROGRESS', 2), event('same-event', 'RESOLVED', 3), event('revisit', 'IN_PROGRESS', 4)],
    }, 'IN_PROGRESS');

    expect(steps.map(step => step.step)).toEqual(['SUBMITTED', 'IN_PROGRESS', 'IN_PROGRESS']);
  });

  it('shows a current terminal rejection as rejected even when history is unavailable', () => {
    expect(buildJourneySteps({ completeness: 'unknown', initialStatus: null, events: [] }, 'CEO_REJECTED_FIN')[0].state).toBe('rejected');
  });

  it('renders an approved journey without green checks for unvisited rejection alternatives', () => {
    render(<WorkflowStepper
      request={{ id: 'request', status: 'TICKET_CLOSED_FIN', createdAt: '2026-11-01T00:00:00Z' }}
      workflowJourney={{
        completeness: 'complete',
        initialStatus: 'PENDING_CEO_APPROVAL_FIN',
        events: [
          event('ceo', 'PENDING_CFO_APPROVAL_FIN', 2),
          event('cfo', 'CFO_APPROVED_FIN', 3),
          event('dceo', 'GROUP_DCEO_APPROVED', 4),
          event('closed', 'TICKET_CLOSED_FIN', 5),
        ],
      }}
    />);

    expect(screen.queryAllByRole('button', { name: /CEO Rejected — rejected/i })).toHaveLength(0);
    expect(screen.getAllByRole('button', { name: /Closed — terminal/i })).toHaveLength(1);
    expect(screen.getAllByRole('list', { name: 'Request workflow journey' })).toHaveLength(1);
  });

  it('keeps a partial CFO journey truthful when the separate approvals show CEO approved', () => {
    render(<WorkflowStepper
      request={{ id: 'finance-request', status: 'PENDING_CFO_APPROVAL_FIN', createdAt: '2026-11-05T06:30:00Z' }}
      workflowJourney={{
        completeness: 'partial',
        initialStatus: null,
        events: [event('cfo-pending', 'PENDING_CFO_APPROVAL_FIN', 2)],
      }}
      approvals={[
        {
          id: 'ceo-approval', approverId: 'ceo', approverType: 'CEO', status: 'APPROVED', comments: null,
          createdAt: '2026-11-05T06:30:00Z', updatedAt: '2026-11-09T07:43:07Z',
          approver: { id: 'ceo', firstName: 'CEO', lastName: 'Approver', email: 'ceo@test.local' }, entity: null,
        },
        {
          id: 'cfo-approval', approverId: 'cfo', approverType: 'CFO', status: 'PENDING', comments: null,
          createdAt: '2026-11-09T07:43:07Z', updatedAt: '2026-11-09T07:43:07Z',
          approver: { id: 'cfo', firstName: 'CFO', lastName: 'Approver', email: 'cfo@test.local' }, entity: null,
        },
      ]}
    />);

    expect(screen.getByRole('status')).toHaveTextContent('History incomplete — only verified journey events are shown.');
    expect(screen.getAllByRole('button', { name: /Pending CFO Approval \(Finance\) — current/i })).toHaveLength(1);
    expect(screen.queryAllByRole('button', { name: /CEO Rejected \(Finance\)/i })).toHaveLength(0);
  });

  it('labels a workflow-version remap as an update rather than an approval decision', () => {
    render(<WorkflowStepper
      request={{ id: 'remapped-request', status: 'PENDING_CFO_APPROVAL_FIN', createdAt: '2026-11-05T06:30:00Z' }}
      workflowJourney={{
        completeness: 'partial',
        initialStatus: null,
        events: [{ ...event('remap', 'PENDING_CFO_APPROVAL_FIN', 4), source: 'workflow_version_publish_remap' }],
      }}
    />);

    expect(screen.getAllByText('Workflow updated')).toHaveLength(1);
    expect(screen.queryAllByRole('button', { name: /CEO Approved/ })).toHaveLength(0);
  });
});
