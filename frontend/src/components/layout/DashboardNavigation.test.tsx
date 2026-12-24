import React from 'react';
import api from '../../services/api';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { WorkloadProvider } from './Workload';
import WorkloadLinks from '../dashboard/WorkloadLinks';
import MobileDrawer from './MobileDrawer';
import LeftRail from './LeftRail';
import { buildNavLinks } from './navConfig';
import EnvironmentBanner from '../ui/EnvironmentBanner';
import NotificationDropdown from '../NotificationDropdown';

const mocks = vi.hoisted(() => ({ approvals: vi.fn(), queue: vi.fn(), unread: 0 }));
vi.mock('../../services/approval.service', () => ({ default: { getPendingApprovals: mocks.approvals } }));
vi.mock('../../services/agent-dashboard.service', () => ({ agentDashboardService: { get: mocks.queue } }));
vi.mock('../../context/NotificationContext', () => ({ useNotifications: () => ({ unreadCount: mocks.unread }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (_: string, fallback: string) => fallback }) }));
const user = { id: 'one', firstName: 'A', lastName: 'B', email: 'a@test.local', roles: ['AGENT'], permissions: ['request:approve', 'credit:approve', 'crm:read'] };
beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); sessionStorage.clear(); });

it('pins, exposes groups and cues remaining scroll only above the bottom', () => {
  render(<MemoryRouter><LeftRail navLinks={buildNavLinks(user)} isActive={() => false} /></MemoryRouter>);
  const pin = screen.getByRole('button', { name: 'Pin sidebar' });
  expect(pin).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(pin);
  expect(screen.getByRole('button', { name: 'Unpin sidebar' })).toHaveAttribute('aria-pressed', 'true');
  expect(localStorage.getItem('cwc-sidebar-pinned')).toBe('true');
  const nav = screen.getByRole('navigation');
  Object.defineProperties(nav, { scrollHeight: { value: 300 }, clientHeight: { value: 100 } });
  fireEvent.scroll(nav);
  expect(screen.getByText('More below')).toBeVisible();
  fireEvent.scroll(nav, { target: { scrollTop: 200 } });
  expect(screen.queryByText('More below')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Tools' }));
  expect(screen.queryByRole('link', { name: 'CRM' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Admin' })).toBeNull();
});

it.each([0, 1, 10, 105])('announces the full unread count %i', count => {
  mocks.unread = count;
  render(<MemoryRouter><NotificationDropdown /></MemoryRouter>);
  const bell = screen.getByRole('button', { name: 'Notifications' });
  expect(bell).toHaveAccessibleDescription(`${count} unread`);
  if (count) expect(within(bell).getByText(count > 99 ? '99+' : String(count))).toBeVisible();
  else expect(within(bell).queryByText('0')).toBeNull();
});

it('retains environment safety copy and dismisses for this session', () => {
  vi.stubEnv('VITE_ENV', 'local');
  const view = render(<EnvironmentBanner />);
  expect(screen.getByText('LOCAL ENVIRONMENT — changes do not affect production.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss environment banner' }));
  view.unmount();
  render(<EnvironmentBanner />);
  expect(screen.queryByRole('region')).toBeNull();
  vi.unstubAllEnvs();
});
function shell(actor: typeof user | null, mobile = false, active = '') {
  const props = { navLinks: buildNavLinks(actor), isActive: (path: string) => path === active };
  return <MemoryRouter><WorkloadProvider user={actor}>
    <LeftRail {...props} /><WorkloadLinks />
    {mobile && <MobileDrawer {...props} isOpen user={actor} onClose={vi.fn()} onLogout={vi.fn()} onOOO={vi.fn()} />}
  </WorkloadProvider></MemoryRouter>;
}

it('shares scoped totals across dashboard, rail and drawer and clears on revocation', async () => {
  mocks.approvals.mockResolvedValue({ pagination: { total: 42 }, data: { requests: [] } });
  mocks.queue.mockResolvedValue({ scope: 'mine', pagination: { total: 72 }, metrics: { open: 72, breached: 3 } });
  const view = render(shell(user));
  const work = within(screen.getByRole('region', { name: 'My work' }));
  expect(await work.findByText('42')).toBeVisible();
  expect(work.getByRole('link', { name: /Service desk approvals/ })).toHaveAttribute('href', '/approvals?scope=itsm');
  expect(work.getByRole('link', { name: /Assigned to me/ })).toHaveAttribute('href', '/agent');
  expect(work.getByText(/3 overdue/)).toBeVisible();
  expect(mocks.queue.mock.calls[0][0]).toEqual({ scope: 'mine', queue: 'open', page: 1, limit: 25, sort: 'updated-desc' });
  view.rerender(shell(user, true));
  for (const n of ['42', '72']) expect(screen.getAllByText(n)).toHaveLength(3);
  expect(mocks.approvals).toHaveBeenCalledTimes(1);
  expect(mocks.queue).toHaveBeenCalledTimes(1);
  view.rerender(shell({ ...user, roles: [], permissions: ['credit:approve'] }));
  expect(screen.queryByText('42')).toBeNull();
  expect(screen.queryByText('72')).toBeNull();
  expect(screen.getByRole('link', { name: 'Approvals' })).toHaveAttribute('href', '/approvals');
  view.rerender(shell(null));
  expect(screen.queryByRole('region')).toBeNull();
});

it('retries only the failed source and suppresses zero and denied badges', async () => {
  mocks.approvals.mockRejectedValueOnce(new Error()).mockRejectedValueOnce({ status: 403 });
  mocks.queue.mockResolvedValue({ scope: 'mine', pagination: { total: 0 }, metrics: { open: 0, breached: 0 } });
  render(shell(user));
  fireEvent.click(await screen.findByRole('button', { name: /Retry/ }));
  await screen.findByText('Access denied');
  expect(mocks.queue).toHaveBeenCalledTimes(1);
  expect(screen.getAllByText('0')).toHaveLength(1);
  expect(within(screen.getByRole('navigation')).queryByText('0')).toBeNull();
});

it('keeps disclosure preferences per account but reveals an active route', () => {
  const actor = { ...user, roles: [], permissions: ['crm:read'] };
  const view = render(shell(actor));
  fireEvent.click(screen.getByRole('button', { name: 'Pin sidebar' }));
  fireEvent.click(screen.getByRole('button', { name: 'Tools' }));
  view.rerender(shell({ ...actor, id: 'two' }));
  expect(screen.getByRole('link', { name: 'CRM' })).toBeVisible();
  view.rerender(shell(actor));
  expect(screen.queryByRole('link', { name: 'CRM' })).toBeNull();
  view.rerender(shell(actor, false, '/crm'));
  expect(screen.getByRole('link', { name: 'CRM' })).toHaveAttribute('aria-current', 'page');
  expect(mocks.queue).not.toHaveBeenCalled();
  expect(mocks.approvals).not.toHaveBeenCalled();
});
it('refreshes after successful decisions and reassignments without polling', async () => {
  mocks.approvals.mockResolvedValueOnce({ pagination: { total: 8 } }).mockResolvedValue({ pagination: { total: 7 } });
  mocks.queue.mockResolvedValueOnce({ scope: 'mine', pagination: { total: 4 }, metrics: { open: 4 } })
    .mockResolvedValue({ scope: 'mine', pagination: { total: 2 }, metrics: { open: 2 } });
  render(shell(user));
  const work = within(screen.getByRole('region'));
  await work.findByText('8');
  const options = { adapter: async (config: Parameters<import('axios').AxiosAdapter>[0]) => ({ config, data: {}, headers: {}, status: 200, statusText: 'OK' }) };
  await api.post('/requests/bulk-action', {}, options);
  await api.put('/requests/id/assign', {}, options);
  expect(await work.findByText('7')).toBeVisible();
  expect(work.getByText('2')).toBeVisible();
  expect(mocks.approvals).toHaveBeenCalledTimes(2);
  expect(mocks.queue).toHaveBeenCalledTimes(2);
});

it('ignores late approvals from the previous account and avoids duplicate single-role destinations', async () => {
  let release!: (value: unknown) => void;
  mocks.approvals.mockReturnValueOnce(new Promise(resolve => { release = resolve; })).mockResolvedValueOnce({ pagination: { total: 14 } });
  const approver = { ...user, roles: [], permissions: ['request:approve'] };
  const view = render(shell(approver));
  await act(async () => {});
  view.rerender(shell({ ...approver, id: 'other' }));
  const nav = within(screen.getByRole('navigation'));
  await nav.findByText('14');
  await act(async () => release({ pagination: { total: 55 } }));
  expect(nav.queryByText('55')).toBeNull();
  expect(nav.getAllByRole('link', { name: /approvals/i })).toHaveLength(1);
});
