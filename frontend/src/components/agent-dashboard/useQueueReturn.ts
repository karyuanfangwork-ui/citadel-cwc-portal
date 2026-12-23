import { useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import type { DashboardQuery } from '../../services/agent-dashboard.service';

// Only retain a single in-memory Back destination. Never persist searches or ticket data.
interface ReturnPoint {
  actor: string;
  key: string;
  query: DashboardQuery;
  mainTop: number;
  tableTop: number;
  reference: string;
  preview: boolean;
}
let destination: ReturnPoint | undefined;

export function useQueueReturn(actor: string) {
  const { key } = useLocation();
  const navigation = useNavigationType();
  const [point] = useState(() => navigation === 'POP' && destination?.actor === actor && destination.key === key ? destination : undefined);
  useLayoutEffect(() => { destination = undefined; }, [actor, key]);
  const remember = (query: DashboardQuery, reference: string, preview: boolean) => {
    destination = {
      actor, key, query, reference, preview,
      mainTop: document.getElementById('main-content')?.scrollTop ?? 0,
      tableTop: document.querySelector('[data-queue-scroll]')?.scrollTop ?? 0,
    };
  };
  return { point, remember };
}

export function useRestoreQueue(point: ReturnPoint | undefined, ready: boolean) {
  const pending = useRef(point);
  useLayoutEffect(() => {
    const saved = pending.current;
    if (!saved || !ready) return;
    pending.current = undefined;
    const main = document.getElementById('main-content');
    const table = document.querySelector('[data-queue-scroll]');
    if (main) main.scrollTop = saved.mainTop;
    if (table) table.scrollTop = saved.tableTop;
    const target = saved.preview
      ? Array.from(document.querySelectorAll<HTMLElement>('[data-ticket-reference]')).find(el => el.dataset.ticketReference === saved.reference)
      : Array.from(document.querySelectorAll<HTMLAnchorElement>('#queue-results a')).find(el => el.getAttribute('href') === `/request/${saved.reference}` && el.getClientRects().length);
    (target ?? document.getElementById('queue-results'))?.focus({ preventScroll: true });
  }, [ready]);
}
