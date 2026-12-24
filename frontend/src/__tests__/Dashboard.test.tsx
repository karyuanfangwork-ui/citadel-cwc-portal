import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '../i18n/config';
import Dashboard from '../../pages/Dashboard';

const api = vi.hoisted(() => ({
  getAllRequests: vi.fn(), getMySummary: vi.fn(), getAllServiceDesks: vi.fn(), getDashboard: vi.fn(),
  user: { id: 'self', firstName: 'Taylor', permissions: [], roles: [] },
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: api.user }) }));
vi.mock('../services/request.service', () => ({ requestService: api }));
vi.mock('../services/serviceDesk.service', () => ({ serviceDeskService: api }));
vi.mock('../services/announcement.service', () => ({ default: api }));
vi.mock('../components/dashboard/WorkloadLinks', () => ({ default: () => null }));
vi.mock('../components/dashboard/RequestPicker', () => ({ default: ({ open }: { open: boolean }) => open ? <div role="dialog" /> : null }));

const page = () => <MemoryRouter><Dashboard /></MemoryRouter>;
const row = { id: 'item', referenceNumber: 'IT-01', summary: '<b>Access</b>', status: 'UNMAPPED_INTERNAL_CODE', needsMyAction: true, updatedAt: '2026-12-01T10:00:00Z' };

beforeEach(() => {
  vi.clearAllMocks();
  api.user.id = 'self';
  api.getMySummary.mockResolvedValue({ open: 63, needsAction: 0, completed: 12 });
  api.getAllRequests.mockResolvedValue({ requests: [row] });
  api.getAllServiceDesks.mockResolvedValue([{ id: 'desk', code: 'IT', name: 'IT Support', isActive: true }]);
  api.getDashboard.mockResolvedValue({ pinned: [], latest: [] });
});

describe('personal dashboard', () => {
  it('links full counts, the five newest submissions and the complete history', async () => {
    render(page());
    expect(await screen.findByText('63')).toBeVisible();
    for (const [label, bucket] of [['63', 'open'], ['0', 'needs-action'], ['12', 'completed'], ['View all requests', 'all']]) {
      expect(screen.getByText(label).closest('a')).toHaveAttribute('href', `/my-requests?view=created&bucket=${bucket}`);
    }
    expect(api.getAllRequests.mock.calls[0][0]).toMatchObject({ requesterId: 'self', limit: 5 });
    expect(screen.getByRole('link', { name: 'IT-01' })).toHaveAttribute('href', '/request/IT-01');
    expect(screen.getByText('Access')).toBeVisible();
    expect(screen.queryByText(row.status)).not.toBeInTheDocument();
    expect(screen.getByText('Review required')).toBeVisible();
  });

  it.each(['getMySummary', 'getAllRequests', 'getDashboard', 'getAllServiceDesks'] as const)('isolates and retries %s', async source => {
    api[source].mockRejectedValueOnce(new Error('failure'));
    render(page());
    const retry = await screen.findByRole('button', { name: /try again/i });
    expect(screen.queryByText('No requests yet')).not.toBeInTheDocument();
    if (source === 'getMySummary') expect(screen.queryByText('0')).not.toBeInTheDocument();
    else expect(screen.getByText('63')).toBeVisible();
    fireEvent.click(retry);
    await waitFor(() => expect(api[source]).toHaveBeenCalledTimes(2));
    expect(await screen.findByText('IT-01')).toBeVisible();
    expect(await screen.findByText('63')).toBeVisible();
    expect(api.getAllRequests).toHaveBeenCalledTimes(source === 'getAllRequests' ? 2 : 1);
  });

  it.each(['New Request', 'Create your first request'])('opens the same picker from %s', async name => {
    api.getAllRequests.mockResolvedValue({ requests: [] });
    render(page());
    await screen.findByText('No requests yet');
    fireEvent.click(screen.getByRole('button', { name }));
    expect(screen.getByRole('dialog')).toBeVisible();
  });

  it('never requests a global list or retains another identity’s data', async () => {
    api.user.id = '';
    const view = render(page());
    expect(api.getAllRequests).not.toHaveBeenCalled();
    api.user.id = 'self';
    view.rerender(page());
    await screen.findByText('IT-01');
    api.user.id = 'new';
    api.getAllRequests.mockResolvedValue({ requests: [] });
    view.rerender(page());
    expect(screen.queryByText('IT-01')).not.toBeInTheDocument();
    await screen.findByText('No requests yet');
  });
});
