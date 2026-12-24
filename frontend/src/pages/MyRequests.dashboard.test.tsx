import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import MyRequests from '../../pages/MyRequests';

const state = vi.hoisted(() => ({ user: { id: 'me' } as { id: string } | null, list: vi.fn() }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock('../services/request.service', () => ({ requestService: { getAllRequests: state.list } }));
function Back() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>Back</button>;
}
function show(query = '') {
  return render(<MemoryRouter initialEntries={['/my-requests' + query]}><Back /><MyRequests /></MemoryRouter>);
}
beforeEach(() => {
  state.user = { id: 'me' };
  state.list.mockReset().mockResolvedValue({ requests: [], pagination: { total: 0, totalPages: 0 } });
});
it.each(['open', 'needs-action', 'completed', 'all'])('opens %s without legacy filters', async bucket => {
  show(`?view=created&bucket=${bucket}`);
  await screen.findByText('No requests found');
  expect(state.list.mock.calls[0][0]).toEqual({ page: 1, limit: 10, view: 'created', bucket });
  expect(screen.getByRole('status')).toHaveTextContent('0');
});
it('defaults to open, resets on filter change and respects Back and shared scope', async () => {
  show();
  await screen.findByText('No requests found');
  expect(state.list.mock.calls[0][0].bucket).toBe('open');
  fireEvent.click(screen.getByRole('button', { name: /completed requests/i }));
  await waitFor(() => expect(state.list.mock.calls.at(-1)?.[0].bucket).toBe('completed'));
  fireEvent.click(screen.getByText('Shared with me'));
  await waitFor(() => expect(state.list.mock.calls.at(-1)?.[0]).toEqual({ page: 1, limit: 10, participantId: 'me' }));
  fireEvent.click(screen.getByText('Back'));
  await waitFor(() => expect(state.list.mock.calls.at(-1)?.[0].bucket).toBe('completed'));
});
it('does not query before authentication', () => {
  state.user = null;
  show();
  expect(state.list).not.toHaveBeenCalled();
});

it('keeps a native detail link and avoids stale results after a permission change', async () => {
  state.list.mockResolvedValueOnce({ requests: [{ id: 'r', referenceNumber: 'IT-42', summary: 'Test',
    status: 'UNMAPPED_INTERNAL', createdAt: '2026-12-24', needsMyAction: true }], pagination: { total: 1, totalPages: 1 } });
  const page = show('?view=all');
  expect(await screen.findByRole('link', { name: 'IT-42' })).toHaveAttribute('href', '/request/IT-42');
  expect(screen.queryByText('UNMAPPED_INTERNAL')).toBeNull();
  Object.assign(state.user!, { permissions: ['request:read'] });
  page.rerender(<MemoryRouter><Back /><MyRequests /></MemoryRouter>);
  expect(screen.queryByText('IT-42')).toBeNull();
  await screen.findByText('No requests found');
});
