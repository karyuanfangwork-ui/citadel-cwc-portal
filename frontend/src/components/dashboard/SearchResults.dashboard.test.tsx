import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { it, expect, vi, beforeEach } from 'vitest';
import api from '../../services/api';
import SearchResults from '../../../pages/SearchResults';
import RequestPicker from './RequestPicker';
import TopBar from '../layout/TopBar';

vi.mock('../NotificationDropdown', () => ({ default: () => null }));

vi.mock('../../services/api', () => ({ default: { get: vi.fn() } }));
const actor = vi.hoisted(() => ({ id: 'me', firstName: 'A', lastName: 'B', roles: ['AGENT'], permissions: [] as string[] }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ user: actor }) }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (_key: string, fallback: string) => fallback }) }));
const services = ['IT', 'HR', 'FINANCE', 'ESM'].map(code => ({ id: code, name: `${code} form`,
  serviceCategory: { id: 'cat', name: 'Category', serviceDesk: { id: 'desk', name: code, code } } }));
const get = vi.mocked(api.get);
const response = (data: object) => ({ data: { data } });
beforeEach(() => { get.mockReset(); actor.permissions = []; actor.roles = ['AGENT']; });

it('focuses visible desktop search with the shortcut but leaves editors alone', () => {
  render(<MemoryRouter><TopBar navLinks={[]} mobileMenuOpen={false} onMobileMenuToggle={vi.fn()} onOOO={vi.fn()} /><textarea /></MemoryRouter>);
  const search = screen.getByRole('searchbox', { name: /requests and services/i });
  fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
  expect(search).toHaveFocus();
  const editor = screen.getByRole('textbox');
  editor.focus();
  fireEvent.keyDown(editor, { key: 'k', metaKey: true });
  expect(editor).toHaveFocus();
});

it('removes privileged groups immediately on role and KB grant revocation', async () => {
  actor.permissions = ['kb:manage'];
  get.mockResolvedValue(response({ articles: [{ id: 'id', slug: 'guide', title: 'Guide' }],
    users: [{ id: 'u', firstName: 'Jane', lastName: 'Doe' }] }));
  const tree = () => <MemoryRouter initialEntries={['/search?q=a']}><SearchResults /></MemoryRouter>;
  const view = render(tree());
  expect(await screen.findByRole('link', { name: 'Guide' })).toHaveAttribute('href', '/kb/guide');
  expect(screen.getByText('Jane Doe')).toBeInTheDocument();
  actor.permissions = [];
  actor.roles = ['END_USER'];
  view.rerender(tree());
  expect(screen.queryByText('Jane Doe')).toBeNull();
  expect(await screen.findByText(/no results found/i)).toBeInTheDocument();
});

it('offers each desk through its category wizard and restores focus on Escape', async () => {
  get.mockResolvedValue(response({ services, hasMore: false }));
  function Harness() {
    const [open, setOpen] = React.useState(false);
    return <><button onClick={() => setOpen(true)}>Open</button><RequestPicker open={open} onClose={() => setOpen(false)} /></>;
  }
  render(<MemoryRouter><Harness /></MemoryRouter>);
  const opener = screen.getByText('Open');
  opener.focus();
  fireEvent.click(opener);
  for (const service of services) {
    expect(await screen.findByRole('link', { name: new RegExp(service.name) })).toHaveAttribute('href', `/${service.id.toLowerCase()}/desk/create/cat?type=${service.id}`);
  }
  await vi.waitFor(() => expect(screen.getByRole('searchbox')).toHaveFocus());
  fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(opener).toHaveFocus();
});

it('distinguishes no access from no matches', async () => {
  get.mockResolvedValue(response({ services: [], hasMore: false }));
  render(<MemoryRouter><RequestPicker open onClose={vi.fn()} /></MemoryRouter>);
  expect(await screen.findByText(/contact your/i)).toBeInTheDocument();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'missing' } });
  expect(await screen.findByText(/no matching services/i)).toBeInTheDocument();
});

it('retries a failed search, groups real links, preserves user information and hides restricted articles', async () => {
  get.mockRejectedValueOnce(new Error()).mockResolvedValue(response({ services, requests: [{ id: 'r', referenceNumber: 'IT-1', summary: 'Issue' }],
    users: [{ id: 'u', firstName: 'Jane', lastName: 'Doe', email: 'j@test.local' }], articles: [{ id: 'a', slug: 'vpn', title: 'Secret' }] }));
  render(<MemoryRouter initialEntries={['/search?q=test']}><SearchResults /></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: /retry/i }));
  expect(await screen.findByRole('heading', { name: 'Services' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /IT form/ })).toHaveAttribute('href', '/it/desk/create/cat?type=IT');
  expect(screen.getByRole('link', { name: /Issue/ })).toHaveAttribute('href', '/request/IT-1');
  expect(screen.getByText('Jane Doe')).toBeInTheDocument();
  expect(screen.queryByText('Secret')).toBeNull();
});
