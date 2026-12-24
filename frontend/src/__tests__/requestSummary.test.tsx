import React from 'react';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import MyRequests from '../../pages/MyRequests';
import SearchResults from '../../pages/SearchResults';


const request = {
  id: 'r', referenceNumber: 'IT-01', createdAt: '2026-01-01', status: 'OPEN',
  summary: 'Help: &lt;p&gt;VPN &lt;a target=&quot;_blank',
};
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'owner', roles: [], permissions: [] } }) }));
vi.mock('../services/request.service', () => ({ requestService: { getAllRequests: async () => ({ requests: [request] }) } }));
const search = vi.hoisted(() => vi.fn());
vi.mock('../services/search.service', async importOriginal => ({
  ...await importOriginal<typeof import('../services/search.service')>(), default: { search },
}));

it('shows the visible title in My Requests', async () => {
  render(<MemoryRouter><MyRequests /></MemoryRouter>);
  expect(await screen.findByText('Help: VPN')).toBeVisible();
});

it.each([
  { shape: 'grouped', data: { requests: [request] } },
  { shape: 'flat', data: [{ type: 'request', id: 'r', title: request.summary, url: '/request/r' }] },
])('shows legacy request titles as plain text in $shape search', async ({ data }) => {
  search.mockResolvedValue(data);
  render(<MemoryRouter initialEntries={['/search?q=VPN']}><SearchResults /></MemoryRouter>);
  expect(await screen.findByText('Help: VPN')).toBeVisible();
});
