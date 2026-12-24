import React, { createContext, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { User } from '../../context/AuthContext';
import { hasAnyRole, hasPermission } from '../../utils/permissions';
import approvalService from '../../services/approval.service';
import { agentDashboardService } from '../../services/agent-dashboard.service';
import api from '../../services/api';

type Counts = { total: number; overdue?: number };
type Result = Counts | 'loading' | 'denied' | 'error';
type Source = { result: Result; retry: () => void };
type Workload = { account?: string; approvals?: Source; queue?: Source; credit?: boolean };
const Context = createContext<Workload>({});
export const useWorkload = () => useContext(Context);
export const approvalPath = '/approvals?scope=itsm';

function valid(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

async function approvals(): Promise<Counts> {
  const data = await approvalService.getPendingApprovals({ page: 1, limit: 1 });
  const total = data?.pagination?.total ?? data?.data?.pagination?.total;
  if (!valid(total)) throw new Error('Missing approval total');
  return { total };
}

async function queue(signal: AbortSignal): Promise<Counts> {
  // A fresh /agent navigation uses these defaults, not URL filters. Only
  // resolution averages are date-limited; open and breached cover all dates.
  const data = await agentDashboardService.get({ scope: 'mine', queue: 'open', page: 1, limit: 25, sort: 'updated-desc' }, signal);
  const total = data.pagination.total;
  if (data.scope !== 'mine' || !valid(total) || total !== data.metrics.open) throw new Error('Queue scope mismatch');
  const overdue = data.metrics.breached;
  return { total, overdue: valid(overdue) && overdue <= total ? overdue : undefined };
}

function useSource(actor: string | undefined, load: (signal: AbortSignal) => Promise<Counts>, version: number): Source | undefined {
  const [snapshot, setSnapshot] = useState<{ actor: string; result: Result }>();
  const [attempt, retry] = React.useReducer(n => n + 1, 0);
  useEffect(() => {
    if (!actor) { setSnapshot(undefined); return; }
    const controller = new AbortController();
    const publish = (result: Result) => {
      if (!controller.signal.aborted) setSnapshot({ actor, result });
    };
    publish('loading');
    // Let StrictMode dispose of a superseded mount before starting a read.
    queueMicrotask(async () => {
      if (controller.signal.aborted) return;
      try { publish(await load(controller.signal)); }
      catch (error) {
        const e = error as { status?: number; response?: { status?: number } };
        const status = e?.status ?? e?.response?.status;
        publish(status === 403 || status === 401 ? 'denied' : 'error');
      }
    });
    return () => controller.abort();
  }, [actor, attempt, load, version]);
  return actor ? { result: snapshot?.actor === actor ? snapshot.result : 'loading', retry } : undefined;
}

export function WorkloadProvider({ user, children }: React.PropsWithChildren<{ user: User | null }>) {
  const account = user?.id ? JSON.stringify([user.tenantId, user.id]) : undefined;
  const actor = account && JSON.stringify([account, user?.roles, user?.permissions, user?.agentTeam, user?.departmentIds]);
  const itsm = hasPermission(user, 'request:approve');
  const agent = hasAnyRole(user, ['AGENT', 'ADMIN']);
  const [version, refresh] = React.useReducer(n => n + 1, 0);
  const { pathname } = useLocation();
  const previous = React.useRef(pathname);
  useEffect(() => {
    if (pathname === '/' && previous.current !== '/') refresh();
    previous.current = pathname;
  }, [pathname]);
  useEffect(() => {
    if (!actor || !(itsm || agent)) return;
    let timer: number | undefined;
    let disposed = false;
    const invalidate = () => {
      if (disposed) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, 250);
    };
    // Coalesce bulk decisions and reassignments, including request-detail actions.
    const id = api.interceptors.response.use(response => {
      const { method, url } = response.config;
      if (/^(post|put|patch|delete)$/i.test(method ?? '') && /^\/(requests|approvals)(\/|$)/.test(url ?? '')) invalidate();
      return response;
    });
    window.addEventListener('focus', invalidate);
    return () => {
      window.clearTimeout(timer);
      disposed = true;
      api.interceptors.response.eject(id);
      window.removeEventListener('focus', invalidate);
    };
  }, [actor, itsm, agent]);
  const pending = useSource(itsm ? actor : undefined, approvals, version);
  const assigned = useSource(agent ? actor : undefined, queue, version);
  return <Context.Provider value={{ account, approvals: pending, queue: assigned, credit: !!actor && hasPermission(user, 'credit:approve') }}>
    {children}
  </Context.Provider>;
}

export function useWorkLabels() {
  const { t } = useTranslation();
  return {
    approvals: t('workload.approvals', 'Service desk approvals'),
    assigned: t('workload.assigned', 'Assigned to me'),
    range: t('workload.range', 'Open · All dates'),
  };
}
