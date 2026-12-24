import api from './api';
import type { User } from '../context/AuthContext';

export interface CatalogueService {
  id: string;
  name: string;
  serviceCategory: {
    id: string;
    name: string;
    serviceDesk: { id: string; name: string; code: 'IT' | 'HR' | 'FINANCE' | 'ESM' };
  };
}

export interface GlobalResults {
  services?: CatalogueService[];
  requests: { id: string; referenceNumber: string; summary: string; description?: string; status: string; serviceDesk?: { name: string } }[];
  articles: { id: string; title: string; slug: string; content?: string }[];
  users: { id: string; firstName: string; lastName: string; email: string; department?: string }[];
}

// Remount result state immediately on identity or grant changes, before effects run.
export function searchScope(user: User) {
  return JSON.stringify([user.tenantId, user.id, user.roles, user.permissions, user.departmentIds, user.agentTeam]);
}


export interface SearchResult {
  type: 'request' | 'article' | 'user';
  id: string;
  title: string;
  excerpt: string;
  url: string;
  meta?: Record<string, string>;
}

const searchService = {
  async search(query: string, signal?: AbortSignal): Promise<GlobalResults | SearchResult[]> {
    const response = await api.get('/search', { params: { q: query }, signal });
    return response.data.data;
  },
  async services(query: string, offset: number, signal: AbortSignal): Promise<{ services: CatalogueService[]; hasMore: boolean }> {
    const response = await api.get('/search/services', { params: { q: query, offset, limit: 20 }, signal });
    return response.data.data;
  },
  async searchRequests(query: string): Promise<SearchResult[]> {
    const response = await api.get(`/search/requests?q=${encodeURIComponent(query)}`);
    return response.data.data ?? [];
  },
  async searchArticles(query: string): Promise<SearchResult[]> {
    const response = await api.get(`/search/articles?q=${encodeURIComponent(query)}`);
    return response.data.data ?? [];
  },
};

export default searchService;
