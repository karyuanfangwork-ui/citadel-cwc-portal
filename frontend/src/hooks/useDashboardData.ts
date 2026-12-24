import { useEffect, useReducer, useState } from 'react';
import { requestService } from '../services/request.service';
import { serviceDeskService } from '../services/serviceDesk.service';
import announcementService from '../services/announcement.service';

interface Desk {
  id: string;
  name: string;
  code: string;
  description?: string | null;
  isActive?: boolean;
}

export interface RecentRequest {
  id: string;
  referenceNumber?: string;
  summary: string;
  status: string;
  updatedAt: string;
  serviceDesk?: { name: string };
  needsMyAction?: boolean;
}

type Result<T> = { state: 'loading' | 'error' | 'denied' } | { state: 'ready'; data: T };

// Each panel owns its request and retry. Dashboard is keyed by principal, so a
// late response can never populate the next account's initial render.
function usePanel<T>(load: (id: string, signal: AbortSignal) => Promise<T>, id: string) {
  const [result, setResult] = useState<Result<T>>({ state: 'loading' });
  const [attempt, retry] = useReducer((value: number) => value + 1, 0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setResult({ state: 'loading' });
    load(id, signal).then(data => {
      if (!signal.aborted) setResult({ state: 'ready', data });
    }).catch(error => {
      const status = error?.response?.status ?? error?.status;
      if (!signal.aborted) setResult({ state: status === 403 || status === 401 ? 'denied' : 'error' });
    });
    return () => controller.abort();
  }, [load, id, attempt]);
  return { ...result, retry };
}

async function loadSummary(_id: string, signal: AbortSignal) {
  const totals = await requestService.getMySummary(signal);
  if (![totals.open, totals.needsAction, totals.completed].every(n => Number.isSafeInteger(n) && n >= 0)) {
    throw new Error('Invalid dashboard totals');
  }
  return totals;
}

async function loadRecent(id: string, signal: AbortSignal): Promise<RecentRequest[]> {
  const result = await requestService.getAllRequests({ requesterId: id, bucket: 'all', limit: 5 }, signal);
  if (!Array.isArray(result.requests)) throw new Error('Invalid request list');
  return result.requests;
}

async function loadDesks() {
  const desks: Desk[] = await serviceDeskService.getAllServiceDesks();
  return desks.filter(desk => desk.isActive !== false);
}

async function loadAnnouncements() {
  const { pinned, latest } = await announcementService.getDashboard();
  const items = [...pinned, ...latest];
  return items.filter((item, i) => items.findIndex(other => other.id === item.id) === i).slice(0, 3);
}

export function useDashboardData(id: string) {
  return {
    summary: usePanel(loadSummary, id),
    recent: usePanel(loadRecent, id),
    desks: usePanel(loadDesks, id),
    announcements: usePanel(loadAnnouncements, id),
  };
}
