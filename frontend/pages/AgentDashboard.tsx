import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../src/context/AuthContext';
import Breadcrumbs from '../src/components/Breadcrumbs';
import { requestService } from '../src/services/request.service';
import type { DashboardQuery, DashboardQueue, DashboardScope } from '../src/services/agent-dashboard.service';
import { useQueueReturn, useRestoreQueue } from '../src/components/agent-dashboard/useQueueReturn';
import { friendlyMessage } from '../src/utils/errorMessages';
import { useAgentDashboard } from '../src/components/agent-dashboard/useAgentDashboard';
import { DashboardSummary } from '../src/components/agent-dashboard/DashboardSummary';
import { DashboardFilters } from '../src/components/agent-dashboard/DashboardFilters';
import { DashboardTabs } from '../src/components/agent-dashboard/DashboardTabs';
import { AttentionQueue } from '../src/components/agent-dashboard/AttentionQueue';
import { TicketTable } from '../src/components/agent-dashboard/TicketTable';
import { DashboardPagination } from '../src/components/agent-dashboard/DashboardPagination';

const defaults: DashboardQuery = { scope: 'mine', queue: 'open', page: 1, limit: 25, sort: 'updated-desc' };
const scopeNames = { mine: 'My work', team: 'My team', accessible: 'All accessible work' };
const control = 'h-9 max-w-full rounded-lg border border-gray-300 bg-white px-2 text-sm focus-visible:ring-2 focus-visible:ring-blue-600 dark:border-gray-600 dark:bg-gray-900';

function Freshness({ asOf }: { asOf: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const date = new Date(asOf);
  const minutes = Math.floor((now - date.getTime()) / 60000);
  return <time dateTime={asOf} title={date.toLocaleString()} className="text-xs text-gray-600 dark:text-gray-300">
    Updated {minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : date.toLocaleString()}
  </time>;
}

export default function AgentDashboard() {
  const { user } = useAuth();
  const actor = JSON.stringify([user?.tenantId, user?.id, user?.agentTeam, user?.roles, user?.permissions]);
  return <SupportQueue key={actor} actor={actor} />;
}

function SupportQueue({ actor }: { actor: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { point, remember } = useQueueReturn(actor);
  const [query, setQuery] = useState<DashboardQuery>(point?.query ?? defaults);
  const { scope, queue, page, search = '', priority = '', slaState = '', requestTypeId = '', sort, attentionOnly = false } = query;
  const [undo, setUndo] = useState<DashboardQuery | null>(null);
  const [focusResults, setFocusResults] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const { data, summary, options, initialLoading, refreshing, searching, error, stale, refresh } = useAgentDashboard(query);
  const canExport = !searching && !stale && Boolean(user?.permissions?.includes('request:export'));
  useRestoreQueue(point, Boolean(data && data.availableScopes.includes(scope)));
  useEffect(() => {
    if (focusResults && data && !searching && !stale) {
      panel.current?.focus();
      setFocusResults(false);
    }
  }, [focusResults, data, searching, stale]);
  const unassignedAllowed = scope !== 'mine';
  const filterIdentity = JSON.stringify(query);
  const resultIdentity = data?.tickets.map((ticket) => ticket.id).join('|') ?? '';
  const visibleSelectedIds = new Set((data?.tickets ?? []).filter((ticket) => selectedIds.has(ticket.id)).map((ticket) => ticket.id));

  useEffect(() => {
    setSelectedIds(new Set()); setExportMessage(null);
  }, [filterIdentity, resultIdentity]);
  useEffect(() => {
    if (!data) return;
    const lastPage = Math.max(1, data.pagination.totalPages);
    if (page > lastPage && !searching) setQuery(current => ({ ...current, page: lastPage }));
  }, [data, page, searching]);

  const update = (changes: Partial<DashboardQuery>) => {
    setUndo(null);
    setFocusResults(false);
    setQuery(current => ({ ...current, page: 1, ...changes }));
  };
  const clearTableFilters = () => update({ search: undefined, priority: undefined, slaState: undefined, attentionOnly: undefined });
  const changeQueue = (value: DashboardQueue) => {
    if (value === 'unassigned' && !unassignedAllowed) return;
    update({ queue: value, attentionOnly: undefined });
  };
  const drill = (target: 'open' | 'DUE_SOON' | 'BREACHED' | 'attention') => {
    setUndo(query);
    setFocusResults(true);
    setQuery({ ...defaults, scope, requestTypeId: query.requestTypeId, limit: query.limit,
      slaState: target === 'DUE_SOON' || target === 'BREACHED' ? target : undefined,
      attentionOnly: target === 'attention' || undefined });
  };
  const toggleOne = (id: string) => setSelectedIds((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const togglePage = () => {
    if (!data) return;
    const visibleIds = data.tickets.map((ticket) => ticket.id);
    setSelectedIds((current) => visibleIds.every((id) => current.has(id))
      ? new Set([...current].filter((id) => !visibleIds.includes(id)))
      : new Set([...current, ...visibleIds]));
  };
  const exportSelected = async () => {
    const idsToExport = data?.tickets.filter((ticket) => selectedIds.has(ticket.id)).map((ticket) => ticket.id) ?? [];
    if (!canExport || idsToExport.length === 0) return;
    setExporting(true); setExportMessage(null);
    try {
      const blob = await requestService.exportXlsx(idsToExport);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `tickets-export-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
      setSelectedIds(new Set()); setExportMessage({ type: 'success', text: 'Export downloaded.' });
    } catch (exportError) {
      setExportMessage({ type: 'error', text: friendlyMessage(exportError, 'Ticket export failed.') });
    } finally { setExporting(false); }
  };

  const noTeam = user?.roles?.includes('AGENT') && !user?.agentTeam;
  const hasFilters = Boolean(search || priority || slaState || attentionOnly);
  const active = queue !== 'open' || search || priority || attentionOnly ? undefined
    : slaState === 'BREACHED' || slaState === 'DUE_SOON' ? slaState : !slaState ? 'open' : undefined;
  const offset = (page - 1) * query.limit;
  const range = !data || searching ? '' : data.pagination.total < 2
    ? (data.pagination.total ? '1 ticket' : '0 tickets')
    : `${offset + 1}–${offset + data.tickets.length} of ${data.pagination.total} tickets`;

  return <div className="mx-auto max-w-[1600px] space-y-2 px-3 py-3 text-gray-900 sm:px-5 dark:text-gray-100">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <div className="[&_nav]:mb-0">
        <Breadcrumbs items={[{ label: 'Home', to: '/' }, { label: 'Support Queue' }]} />
        <h1 className="text-2xl font-bold tracking-tight">Support Queue</h1>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {options && <>
          <div className="min-w-0">
            {options.scopes.length > 1
              ? <select aria-label="Work scope" className={control} value={scope} onChange={event => {
                const next = event.target.value as DashboardScope;
                update({ scope: next, requestTypeId: undefined, queue: next === 'mine' && queue === 'unassigned' ? 'open' : queue });
              }}>{options.scopes.map(value => <option key={value} value={value}>{value === 'team' && user?.agentTeam ? `My team · ${user.agentTeam}` : scopeNames[value]}</option>)}</select>
              : <span className="text-sm font-semibold">{scopeNames[scope]}</span>}
            {noTeam && <p role="status" className="text-xs text-gray-600 dark:text-gray-300">No support team assigned · Ask an administrator</p>}
          </div>
          <select aria-label="Request type" className={`${control} w-48`} value={requestTypeId} onChange={event => update({ requestTypeId: event.target.value || undefined })}>
            <option value="">All request types</option>
            {options.types.map(type => <option key={type.id} value={type.id}>{type.name}</option>)}
          </select>
        </>}
        {summary && <Freshness asOf={summary.asOf} />}
        <button type="button" onClick={refresh} disabled={initialLoading || refreshing} className={`${control} font-medium hover:border-blue-500 disabled:opacity-60`}>{refreshing ? 'Refreshing…' : 'Refresh'}</button>
      </div>
    </header>
    {stale && <p role="status" className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Refresh failed. Showing the last successful dashboard snapshot. {error ? friendlyMessage(error, '') : ''}</p>}
    {!data && Boolean(error) && <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900">
      {friendlyMessage(error, 'Could not load the support queue.')}
      <button type="button" onClick={refresh} className="ml-3 underline">Retry</button>
      <button type="button" onClick={() => { setQuery(defaults); setFocusResults(false); setUndo(null); refresh(); }} className="ml-3 underline">Reset queue</button>
    </div>}
    {summary && <>
      <DashboardSummary data={summary} active={active} loading={false} onOpen={() => drill('open')} onDueSoon={() => drill('DUE_SOON')} onBreached={() => drill('BREACHED')} />
      <AttentionQueue total={summary.attention.total} tickets={summary.attention.tickets}
        onViewOpen={summary.supportsAttentionFilter ? () => drill('attention') : undefined}
        onNavigate={ticket => { remember(query, ticket.reference, true); navigate(`/request/${ticket.reference}`); }} />
    </>}
    {options && <>
      <DashboardTabs queue={queue} range={range} counts={searching ? undefined : data?.queueCounts} showUnassigned={unassignedAllowed} onChange={changeQueue} />
      <DashboardFilters search={search} priority={priority} slaState={slaState} sort={sort} hasFilters={hasFilters} searching={searching}
        attentionOnly={attentionOnly} onRemoveAttention={() => update({ attentionOnly: undefined })}
        onSearch={value => update({ search: value.slice(0, 200) || undefined })}
        onPriority={value => update({ priority: value || undefined })}
        onSla={value => update({ slaState: value || undefined })}
        onSort={value => update({ sort: value })} onClear={clearTableFilters} />
    </>}
    {undo && <p role="status" className="text-sm">{attentionOnly ? 'Showing only open tickets requiring attention.' : 'Showing open tickets by latest update.'} {(undo.priority || undo.slaState || undo.search || undo.attentionOnly) && 'Previous list filters replaced.'}
      <button type="button" className="ml-2 font-medium underline" onClick={() => { setQuery(undo); setUndo(null); setFocusResults(false); }}>Undo</button>
    </p>}
    <div ref={panel} id="queue-results" role={options ? 'tabpanel' : undefined} aria-labelledby={options ? `queue-tab-${queue}` : undefined}
      tabIndex={-1} aria-busy={initialLoading || searching} className="rounded-xl focus-visible:ring-2 focus-visible:ring-blue-600"
      onClickCapture={event => {
        const href = (event.target as Element).closest('a')?.getAttribute('href');
        if (href?.startsWith('/request/') && !event.metaKey && !event.ctrlKey) remember(query, href.slice('/request/'.length), false);
      }}>
      {initialLoading && <p role="status" className="py-8 text-center text-sm">Loading tickets…</p>}
      {data && <>
      {!data.pagination.total && hasFilters && <p className="text-sm">No tickets match these filters.</p>}
      <TicketTable tickets={data.tickets} canExport={canExport} selectedIds={visibleSelectedIds} onToggle={toggleOne} onTogglePage={togglePage} onExport={exportSelected} exporting={exporting} />
      {exportMessage && <p role={exportMessage.type === 'error' ? 'alert' : 'status'} className="my-2 text-sm">{exportMessage.text}</p>}
      <DashboardPagination page={data.pagination.page} limit={query.limit} total={data.pagination.total} totalPages={data.pagination.totalPages} onPage={value => update({ page: value })} onLimit={limit => update({ limit })} />
      </>}
    </div>
    <span className="sr-only" aria-live="polite">{refreshing ? 'Refreshing queue' : ''}</span>
  </div>;
}
