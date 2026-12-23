import { useState } from 'react';
import type { DashboardTicket } from '../../services/agent-dashboard.service';
import { slaPresentation } from './slaPresentation';
import { stripHtml } from '../../utils/format';

interface Props {
  total: number;
  tickets: DashboardTicket[];
  onViewOpen?: () => void;
  onNavigate: (ticket: DashboardTicket) => void;
}

const action = 'min-h-8 rounded px-1 font-medium underline underline-offset-2 focus-visible:outline-2';

export function AttentionQueue({ total, tickets, onViewOpen, onNavigate }: Props) {
  const [expanded, setExpanded] = useState(false);
  if (!total) return null;

  function preview(ticket: DashboardTicket) {
    const sla = slaPresentation(ticket.sla.state, ticket.sla.remainingMs);
    const priority = ticket.priority === 'CRITICAL' ? 'Critical priority' : ticket.priority === 'HIGH' ? 'High priority' : null;
    const summary = stripHtml(ticket.summary).trim() || 'Untitled request';
    return <button type="button" data-ticket-reference={ticket.reference} title={summary} onClick={() => onNavigate(ticket)}
      aria-label={[ticket.reference, summary, priority].filter(Boolean).join(' · ')} aria-describedby={`attention-sla-${ticket.id}`}
      className="group flex min-h-8 w-full min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded px-1 text-left hover:underline focus-visible:outline-2 lg:flex-nowrap">
      <span className="font-mono font-semibold underline underline-offset-2">{ticket.reference}</span>
      <span className={`min-w-0 flex-1 basis-36 text-sm [overflow-wrap:anywhere] ${expanded ? '' : 'lg:truncate lg:group-focus-visible:whitespace-normal'}`}>{summary}</span>
      {priority && <span className="shrink-0 font-medium">{priority}</span>}
      <span id={`attention-sla-${ticket.id}`} className={`shrink-0 rounded px-2 py-1 ${sla.className}`}>{sla.label}</span>
    </button>;
  }

  return <section aria-labelledby="agent-attention-heading" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1 text-xs text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
    <div className="flex flex-wrap items-center gap-x-3">
      <h2 id="agent-attention-heading" className="text-sm font-semibold">Needs attention ({total})</h2>
      {tickets.length > 0 && <div className="order-last min-w-0 basis-full lg:order-none lg:flex-1">{preview(tickets[0])}</div>}
      {tickets.length > 1 && <button type="button" aria-expanded={expanded} aria-controls="attention-previews" className={action} onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Show less' : `Preview ${tickets.length - 1} more`}
      </button>}
      {onViewOpen && <button type="button" onClick={onViewOpen} className={`${action} ml-auto`}>View all requiring attention</button>}
    </div>
    {tickets.length > 1 && <ul id="attention-previews" hidden={!expanded}>
      {expanded && tickets.slice(1).map((ticket) => <li key={ticket.id}>{preview(ticket)}</li>)}
    </ul>}
  </section>;
}
