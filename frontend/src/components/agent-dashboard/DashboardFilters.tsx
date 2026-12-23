import { useState } from 'react';
import type { DashboardPriority, DashboardSlaState, DashboardSort } from '../../services/agent-dashboard.service';

interface Props {
  search: string;
  priority: DashboardPriority | '';
  slaState: DashboardSlaState | '';
  sort: DashboardSort;
  hasFilters: boolean;
  searching: boolean;
  attentionOnly: boolean;
  onRemoveAttention: () => void;
  onSearch: (value: string) => void;
  onPriority: (value: DashboardPriority | '') => void;
  onSla: (value: DashboardSlaState | '') => void;
  onSort: (value: DashboardSort) => void;
  onClear: () => void;
}

const control = 'h-9 min-w-0 w-full rounded-md border border-gray-300 bg-white px-2 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-gray-600 dark:bg-gray-900 dark:focus-visible:outline-blue-300';
const remove = 'h-8 min-w-7 rounded text-lg hover:bg-blue-100 focus-visible:outline-2 dark:hover:bg-blue-900';

export function DashboardFilters(props: Props) {
  const [expanded, setExpanded] = useState(false);
  const count = Number(Boolean(props.priority)) + Number(Boolean(props.slaState));
  return <div className="flex flex-wrap items-center gap-2 py-1.5 text-sm text-gray-900 dark:text-gray-100" role="search" aria-label="Queue filters">
    <div className="flex min-w-0 flex-1 items-center gap-1 md:flex-[2_1_14rem]">
      <input className={control} type="search" maxLength={200} value={props.search} onChange={(e) => props.onSearch(e.target.value)}
        aria-label="Search this queue" placeholder="Search this queue" aria-describedby="queue-search-hint" />
      <span id="queue-search-hint" className="sr-only">Reference, summary, requester, or request type</span>
      {props.search && <button type="button" aria-label="Remove search filter" className={remove} onClick={() => props.onSearch('')}>×</button>}
    </div>
    <button type="button" className="h-9 rounded-md border px-2 focus-visible:outline-2 md:hidden" aria-expanded={expanded} aria-controls="queue-options" onClick={() => setExpanded(!expanded)}>
      Filters & sort{count ? ` (${count})` : ''}
    </button>
    <div id="queue-options" className={`${expanded ? 'flex' : 'hidden'} basis-full flex-wrap gap-2 md:contents`}>
    <div className="flex min-w-0 flex-[1_1_8rem] items-center gap-1">
      <select className={control} aria-label="Priority" value={props.priority} onChange={(e) => props.onPriority(e.target.value as DashboardPriority | '')}>
        <option value="">All priorities</option>
        {(['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const).map((value) => <option key={value} value={value}>{value[0] + value.slice(1).toLowerCase()}</option>)}
      </select>
      {props.priority && <button type="button" className={remove} aria-label="Remove priority filter" onClick={() => props.onPriority('')}>×</button>}
    </div>
    <div className="flex min-w-0 flex-[1_1_10rem] items-center gap-1">
      <select className={control} aria-label="Resolution SLA" value={props.slaState} onChange={(e) => props.onSla(e.target.value as DashboardSlaState | '')}>
        <option value="">All SLA states</option>
        <option value="BREACHED">Breached</option><option value="DUE_SOON">Due soon</option><option value="ON_TRACK">On track</option>
        <option value="PAUSED">Paused</option><option value="NO_SLA">No SLA</option><option value="MET">Met SLA</option><option value="MISSED">Missed SLA</option>
        <option value="NOT_APPLICABLE">Not applicable</option><option value="UNKNOWN">Unavailable</option>
      </select>
      {props.slaState && <button type="button" className={remove} aria-label="Remove SLA filter" onClick={() => props.onSla('')}>×</button>}
    </div>
    <label className="flex min-w-0 flex-[1_1_11rem] items-center gap-1">Sort
      <select className={control} aria-label="Sort tickets" value={props.sort} onChange={(e) => props.onSort(e.target.value as DashboardSort)}>
        <option value="urgency">SLA urgency</option><option value="created-desc">Latest created</option><option value="created-asc">Oldest created</option><option value="updated-desc">Latest updated</option>
      </select>
    </label>
    </div>
    {props.attentionOnly && <button type="button" className="h-8 rounded-full bg-amber-100 px-2 text-xs font-medium text-amber-950 focus-visible:outline-2 dark:bg-amber-900 dark:text-amber-100" aria-label="Remove attention filter" onClick={props.onRemoveAttention}>Attention only ×</button>}
    {props.searching && <span className="text-xs" role="status">Searching…</span>}
    {props.hasFilters && <button type="button" onClick={props.onClear} className="h-9 rounded px-1 font-medium text-blue-700 underline focus-visible:outline-2 dark:text-blue-300">Clear filters</button>}
  </div>;
}
