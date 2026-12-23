import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import WorkflowCockpit from '../WorkflowCockpit';

vi.mock('../DecisionPanel', () => ({ default: () => <button>Review request</button> }));
vi.mock('../ParticipantsSection', () => ({ default: () => null }));

const request = {
  id: 'req', status: 'COMPLETED', serviceDeskCode: 'HR', createdAt: '2026-12-22T13:33:00',
  slaDueAt: '2026-12-23T13:33:00', slaPausedAt: '2026-12-22T14:33:00',
};
const props = {
  request, user: { id: 'u', roles: ['AGENT'] }, onActionComplete: vi.fn(),
  workflowSteps: [{ step: 'COMPLETED', label: 'Hiring complete', order: 1, isFinal: false }],
  workflowJourney: { initialStatus: 'SUBMITTED', events: [], completeness: 'partial' as const },
};

describe('WorkflowCockpit', () => {
  it('keeps one paused SLA above actions for a non-final stage, including the mobile sheet', () => {
    render(<WorkflowCockpit {...props} />);
    expect(screen.getByText('22 Dec 2026, 1:33 PM')).toBeVisible();
    const sla = screen.getByText('SLA PAUSED');
    expect(sla.compareDocumentPosition(screen.getByText('Review request')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Workflow Actions' }));
    const dialog = screen.getByRole('dialog', { name: 'Workflow' });
    expect(within(dialog).getByText('SLA PAUSED')).toBe(screen.getByText('SLA PAUSED'));
    expect(screen.queryByText(/remaining|overdue|Breached/)).toBeNull();
    expect(screen.getAllByRole('list')).toHaveLength(1);
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Workflow Actions' })).toHaveFocus();
  });

  it('suppresses stale clocks for configured terminal, legacy closed and resolved requests', () => {
    const { rerender } = render(<WorkflowCockpit {...props} request={{ ...request, status: 'ARCHIVED' }}
      workflowSteps={[{ step: 'ARCHIVED', label: 'Archived', order: 1, isFinal: true }]} />);
    expect(screen.getByText('Archived')).toBeVisible();
    expect(screen.queryByText(/SLA/)).toBeNull();
    rerender(<WorkflowCockpit {...props} request={{ ...request, status: 'TICKET_CLOSED_FIN' }} />);
    expect(screen.queryByText(/SLA/)).toBeNull();
    rerender(<WorkflowCockpit {...props} request={{ ...request, status: 'IN_REVIEW', resolvedAt: request.createdAt }} />);
    expect(screen.queryByText(/SLA/)).toBeNull();
  });
});
