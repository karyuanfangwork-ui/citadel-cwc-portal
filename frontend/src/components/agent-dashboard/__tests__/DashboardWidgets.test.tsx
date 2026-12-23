// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DashboardSummary } from '../DashboardSummary';
import { DashboardFilters } from '../DashboardFilters';
import { DashboardTabs } from '../DashboardTabs';
import { AttentionQueue } from '../AttentionQueue';
import { DashboardPagination } from '../DashboardPagination';
import { AgentDashboardResponse, DashboardTicket } from '../../../services/agent-dashboard.service';

const now = '2026-10-10T12:00:00.000Z';
const ticket: DashboardTicket = {
  id: 'ticket-1', reference: 'IT-001', summary: 'Replace laptop', priority: 'HIGH', status: 'IN_PROGRESS', isTerminal: false,
  createdAt: now, updatedAt: now, requester: { id: 'requester-1', name: 'Sam Requester' },
  assignee: { id: 'agent-1', name: 'Ari Agent' }, assignedTeam: 'IT',
  requestType: { id: 'type-1', name: 'Laptop Support' },
  sla: { state: 'BREACHED', dueAt: '2026-10-10T11:00:00.000Z', remainingMs: -60 * 60_000, completedAt: null, evidence: 'legacy-request' },
};
const response: AgentDashboardResponse = {
  asOf: now, scope: 'mine', scopeLabel: 'My work', availableScopes: ['mine', 'team'],
  metrics: { open: 3, dueSoon: 1, breached: 1, avgResolutionHours: null, resolutionSampleSize: 0, resolutionWindow: { from: '2026-09-10T12:00:00.000Z', to: now } },
  queueCounts: { open: 3, closed: 1, all: 4, unassigned: 1 },
  requestTypes: [{ id: 'type-1', name: 'Laptop Support' }],
  attention: { total: 1, tickets: [ticket] }, tickets: [ticket],
  pagination: { page: 1, limit: 25, total: 4, totalPages: 1 },
};

const requiredFilterProps = {
  search: '', priority: '' as const, slaState: '' as const, sort: 'urgency' as const,
  searching: false, hasFilters: false, attentionOnly: false, onRemoveAttention: vi.fn(),
  onSearch: vi.fn(), onPriority: vi.fn(), onSla: vi.fn(), onSort: vi.fn(), onClear: vi.fn(),
};

describe('Agent Dashboard summary and scope widgets', () => {
  it('distinguishes unavailable averages and wires summary card actions', async () => {
    const user = userEvent.setup();
    const onOpen = vi.fn();
    const onDueSoon = vi.fn();
    const onBreached = vi.fn();
    render(<DashboardSummary active="BREACHED" data={response} loading={false} onOpen={onOpen} onDueSoon={onDueSoon} onBreached={onBreached} />);

    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByText(/No resolutions in 30 days/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /SLA breached/, pressed: true })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Due soon.*24 hours/, pressed: false })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /SLA breached/ }));
    expect(onBreached).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: /Due soon/ }));
    expect(onDueSoon).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: /Open tickets/ }));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('renders the server attention total and delegates item and exact attention navigation', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    const onViewOpen = vi.fn();
    render(<AttentionQueue total={4} tickets={[ticket]} onViewOpen={onViewOpen} onNavigate={onNavigate} />);

    expect(screen.getByRole('heading', { name: 'Needs attention (4)' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'View all requiring attention' }));
    expect(onViewOpen).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /IT-001/ })).toHaveAccessibleDescription(/overdue/i);
    await user.click(screen.getByRole('button', { name: /IT-001/ }));
    expect(onNavigate).toHaveBeenCalledWith(ticket);
  });

  it('expands additional previews with priority reasons without offering an unsupported filter', async () => {
    const user = userEvent.setup();
    const second = { ...ticket, id: '2', reference: 'IT-002', sla: { ...ticket.sla, state: 'PAUSED' as const } };
    const { rerender } = render(<AttentionQueue total={2} tickets={[ticket, second]} onNavigate={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /View all/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /IT-002/ })).toBeNull();
    await user.click(screen.getByRole('button', { expanded: false }));
    expect(screen.getByRole('button', { name: /IT-002.*High priority/i })).toHaveAttribute('data-ticket-reference', 'IT-002');
    rerender(<AttentionQueue total={0} tickets={[]} onNavigate={vi.fn()} />);
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('keeps scope controls out of the queue toolbar and routes changes', async () => {
    const user = userEvent.setup();
    const props = { ...requiredFilterProps, hasFilters: true };
    render(<DashboardFilters {...props} />);

    expect(screen.queryByLabelText('Work scope')).toBeNull();
    expect(screen.queryByLabelText('Request type')).toBeNull();
    await user.type(screen.getByRole('searchbox', { name: 'Search this queue' }), 'a');
    await user.selectOptions(screen.getByLabelText('Priority'), 'HIGH');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Resolution SLA' }), 'UNKNOWN');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Sort tickets' }), 'created-asc');
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

    expect(props.onSearch).toHaveBeenCalledWith('a');
    expect(props.onPriority).toHaveBeenCalledWith('HIGH');
    expect(props.onSla).toHaveBeenCalledWith('UNKNOWN');
    expect(props.onSort).toHaveBeenCalledWith('created-asc');
    expect(props.onClear).toHaveBeenCalledTimes(1);
  });

  it('uses semantic tabs and passes the selected queue to the page', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<DashboardTabs queue="open" range="1–3 of 3" counts={response.queueCounts} showUnassigned onChange={onChange} />);

    expect(screen.getByRole('tab', { name: /Open/ })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('tab', { name: /Closed/ }));
    expect(onChange).toHaveBeenCalledWith('closed');
    expect(screen.getByRole('tab', { name: /Unassigned/ })).toBeInTheDocument();
  });

  it('removes active queue filters independently', async () => {
    const user = userEvent.setup();
    const props = { ...requiredFilterProps, onClear: vi.fn() };
    const { rerender } = render(<DashboardFilters {...props} />);
    expect(screen.queryByRole('button', { name: 'Clear filters' })).toBeNull();
    rerender(<DashboardFilters {...props} hasFilters attentionOnly search="IT" priority="HIGH" slaState="PAUSED" />);
    for (const [name, callback] of [['search', props.onSearch], ['priority', props.onPriority], ['SLA', props.onSla]] as const) {
      await user.click(screen.getByRole('button', { name: new RegExp(`Remove ${name}`, 'i') }));
      expect(callback).toHaveBeenCalledWith('');
    }
    await user.click(screen.getByRole('button', { name: /Remove attention/i }));
    expect(props.onRemoveAttention).toHaveBeenCalledOnce();
    expect(props.onClear).not.toHaveBeenCalled();
  });

  it('links the active tab and wraps keyboard navigation over permitted queues only', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<DashboardTabs queue="open" range="0–0 of 0" counts={response.queueCounts} showUnassigned={false} onChange={onChange} />);
    expect(screen.getByText('0–0 of 0')).toHaveAttribute('aria-live', 'polite');
    expect(screen.queryByRole('tab', { name: /Unassigned/ })).toBeNull();
    await user.tab();
    expect(document.activeElement).toHaveAttribute('id', 'queue-tab-open');
    expect(document.activeElement).toHaveAttribute('aria-controls', 'queue-results');
    for (const [key, queue] of [['ArrowLeft', 'all'], ['ArrowRight', 'open'], ['End', 'all'], ['Home', 'open']]) {
      await user.keyboard(`{${key}}`);
      expect(document.activeElement).toHaveAttribute('id', `queue-tab-${queue}`);
      expect(onChange).toHaveBeenLastCalledWith(queue);
    }
  });

  it.each([0, 1])('keeps a single range by the tabs with %i tickets', (total) => {
    const range = total ? '1 ticket' : '0 tickets';
    render(<><DashboardTabs queue="open" range={range} counts={response.queueCounts} showUnassigned={false} onChange={vi.fn()} />
      <DashboardPagination page={1} limit={25} total={total} totalPages={total} onPage={vi.fn()} onLimit={vi.fn()} /></>);
    expect(screen.getByText(range)).toBeInTheDocument();
    expect(screen.getByText(`${total}–${total} of ${total}`)).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });
});
