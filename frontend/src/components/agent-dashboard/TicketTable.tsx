import { Link } from 'react-router-dom';
import type { DashboardTicket } from '../../services/agent-dashboard.service';
import { STATUS_CONFIG } from '../../../constants';
import { slaPresentation } from './slaPresentation';
import { stripHtml } from '../../utils/format';

interface Props {
  tickets: DashboardTicket[];
  canExport: boolean;
  selectedIds: Set<string>;
  onToggle: (id: string) => void;
  onTogglePage: () => void;
  onExport: () => void;
  exporting: boolean;
}

function humanLabel(value: string, fallback: string) {
  const text = value.replace(/[_-]+/g, ' ').trim().toLowerCase();
  return text ? text[0].toUpperCase() + text.slice(1) : fallback;
}

const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:focus-visible:outline-blue-300';
const secondary = 'text-xs text-gray-600 dark:text-gray-300';

function ResolutionSla({ sla }: Pick<DashboardTicket, 'sla'>) {
  const { label, className } = slaPresentation(sla.state, sla.remainingMs);
  const badge = `rounded px-1.5 py-0.5 text-xs font-semibold ${className}`;
  if (!sla.dueAt) return <span className={badge}>{label}</span>;
  return <details>
    <summary className={`w-fit cursor-pointer ${badge} ${focus}`}>{label}<span className="sr-only"> — Deadline</span></summary>
    <div className={`mt-1 ${secondary}`}>Deadline: <time dateTime={sla.dueAt}>{new Date(sla.dueAt).toLocaleString()}</time></div>
  </details>;
}

export function TicketTable({ tickets, canExport, selectedIds, onToggle, onTogglePage, onExport, exporting }: Props) {
  const count = tickets.filter(ticket => selectedIds.has(ticket.id)).length;
  const allSelected = tickets.length > 0 && count === tickets.length;
  return <section aria-label="Ticket results" className="@container min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100">
    {canExport && count > 0 && <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 px-3 py-2 dark:border-gray-700">
      <button type="button" onClick={onExport} disabled={exporting} className={`rounded-lg bg-blue-700 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-60 ${focus}`}>
        {exporting ? 'Exporting…' : `Export ${count} selected tickets on this page`}
      </button>
      <p className={secondary}>Selection clears when you change pages or filters.</p>
    </div>}
    <div data-queue-scroll className="max-h-[70dvh] overflow-auto scroll-pt-12">
      {!tickets.length ? <div className="p-8 text-center">
        <h3 className="font-semibold">No tickets in this queue</h3>
        <p className={`mt-1 ${secondary}`}>Try another queue or clear the active filters.</p>
      </div> : <table className="block w-full table-fixed text-left text-sm text-inherit @min-[56rem]:table">
        <caption className="sr-only">Support queue tickets</caption>
        <thead className="sticky top-0 z-10 block bg-gray-50 text-xs text-gray-700 dark:bg-gray-800 dark:text-gray-200 @min-[56rem]:table-header-group">
          <tr className="block @min-[56rem]:table-row @min-[56rem]:[&>th]:px-2 @min-[56rem]:[&>th]:py-2">
            {canExport && <th scope="col" className="block px-3 py-2 @min-[56rem]:table-cell @min-[56rem]:w-10">
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" aria-label="Select all tickets on this page" checked={allSelected} onChange={onTogglePage}
                  ref={el => { if (el) el.indeterminate = count > 0 && !allSelected; }} className={`size-4 ${focus}`} />
                <span className="@min-[56rem]:hidden">Select all tickets on this page</span>
              </label>
            </th>}
            <th scope="col" className="sr-only @min-[56rem]:not-sr-only">Ticket</th>
            <th scope="col" className="sr-only @min-[56rem]:not-sr-only @min-[56rem]:w-[16%]">Owner / team</th>
            <th scope="col" className="sr-only @min-[56rem]:not-sr-only @min-[56rem]:w-20">Priority</th>
            <th scope="col" className="sr-only @min-[56rem]:not-sr-only @min-[56rem]:w-[16%]">Status</th>
            <th scope="col" className="sr-only @min-[56rem]:not-sr-only @min-[56rem]:w-48">Resolution SLA</th>
            <th scope="col" className="sr-only @min-[56rem]:not-sr-only @min-[56rem]:w-[16%]">Requester / updated</th>
          </tr>
        </thead>
        <tbody className="block divide-y divide-gray-200 dark:divide-gray-700 @min-[56rem]:table-row-group">{tickets.map(ticket => {
          const summary = stripHtml(ticket.summary).trim() || 'Untitled request';
          const path = `/request/${ticket.reference}`;
          const configured = STATUS_CONFIG[ticket.status as keyof typeof STATUS_CONFIG]?.label;
          const status = configured && configured !== configured.toUpperCase() ? configured : humanLabel(configured ?? ticket.status, 'Unknown status');
          const priorityTone = ticket.priority === 'CRITICAL' ? 'bg-red-100 text-red-900'
            : ticket.priority === 'HIGH' ? 'bg-amber-100 text-amber-900' : 'bg-gray-100 text-gray-700';
          const updated = new Date(ticket.updatedAt).toLocaleString();
          const overdue = ticket.sla.state === 'BREACHED' && !ticket.isTerminal;
          return <tr key={ticket.id} className={`relative grid grid-cols-2 gap-2 p-3 [overflow-wrap:anywhere] hover:bg-gray-50 dark:hover:bg-gray-800 @min-[56rem]:table-row @min-[56rem]:[&>td]:px-2 @min-[56rem]:[&>td]:py-1.5 ${overdue ? 'border-l-2 border-l-red-500' : ''}`}>
            {canExport && <td className="absolute right-3 top-3 @min-[56rem]:static">
              <input type="checkbox" aria-label={`Select ${ticket.reference}`} checked={selectedIds.has(ticket.id)} onChange={() => onToggle(ticket.id)} className={`size-4 cursor-pointer ${focus}`} />
            </td>}
            <td className="col-span-2 min-w-0 pr-7">
              <div className="flex items-baseline gap-2">
                <Link className={`shrink-0 whitespace-nowrap font-mono text-xs text-blue-700 underline dark:text-blue-300 ${focus}`} to={path}>{ticket.reference}</Link>
                <span className={`truncate ${secondary}`} title={ticket.requestType?.name}>{ticket.requestType?.name || 'No request type'}</span>
              </div>
              <Link className={`block font-semibold hover:underline @min-[56rem]:truncate focus:whitespace-normal ${focus}`} title={summary} to={path}>{summary}</Link>
            </td>
            <td className="col-span-2 min-w-0">
              <span className={`@min-[56rem]:hidden ${secondary}`}>Owner: </span>
              <span className="@min-[56rem]:block @min-[56rem]:truncate" title={ticket.assignee?.name}>{ticket.assignee?.name || 'Unassigned'}</span>
              {ticket.assignedTeam && <span className={`ml-2 @min-[56rem]:ml-0 @min-[56rem]:block @min-[56rem]:truncate ${secondary}`} title={ticket.assignedTeam}>{ticket.assignedTeam}</span>}
            </td>
            <td><span className={`block @min-[56rem]:hidden ${secondary}`}>Priority</span>
              <span className={`inline-block rounded px-1.5 py-0.5 text-xs font-medium ${priorityTone}`}>{humanLabel(ticket.priority, 'Not set')}</span>
            </td>
            <td><span className={`block @min-[56rem]:hidden ${secondary}`}>Status</span>
              <span title={status} className={`block w-fit rounded px-1.5 py-0.5 text-xs font-medium ${ticket.isTerminal ? 'bg-gray-100 text-gray-700' : 'bg-blue-50 text-blue-900'}`}>{status}</span>
            </td>
            <td className="col-span-2"><ResolutionSla sla={ticket.sla} /></td>
            <td className="col-span-2 min-w-0">
              <span className={`@min-[56rem]:hidden ${secondary}`}>Requester: </span>
              <span className="@min-[56rem]:block @min-[56rem]:truncate" title={ticket.requester?.name}>{ticket.requester?.name || 'Unknown requester'}</span>
              <time dateTime={ticket.updatedAt} title={updated} className={`block @min-[56rem]:truncate ${secondary}`}><span className="@min-[56rem]:hidden">Updated </span>{updated}</time>
            </td>
          </tr>;
        })}</tbody>
      </table>}
    </div>
  </section>;
}