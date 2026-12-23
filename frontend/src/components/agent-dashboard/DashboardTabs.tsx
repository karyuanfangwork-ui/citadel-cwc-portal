import { DashboardQueue } from '../../services/agent-dashboard.service';

interface Props { range: string; queue: DashboardQueue; counts?: Record<DashboardQueue, number>; showUnassigned: boolean; onChange: (queue: DashboardQueue) => void; }
const tabs: { key: DashboardQueue; label: string }[] = [
  { key: 'open', label: 'Open' }, { key: 'closed', label: 'Closed' }, { key: 'all', label: 'All' }, { key: 'unassigned', label: 'Unassigned' },
];
export function DashboardTabs({ queue, counts, showUnassigned, onChange, range }: Props) {
  const visible = tabs.filter((tab) => tab.key !== 'unassigned' || showUnassigned);
  return <div className="flex flex-wrap items-center justify-between gap-x-2 border-b border-gray-200 text-gray-700 dark:border-gray-700 dark:text-gray-200">
    <div role="tablist" aria-label="Request queues" className="flex min-w-0 flex-wrap">
      {visible.map(({ key, label }, index) => (
        <button key={key} id={`queue-tab-${key}`} type="button" role="tab" aria-controls="queue-results"
          aria-selected={queue === key} tabIndex={queue === key ? 0 : -1} onClick={() => onChange(key)}
          onKeyDown={(event) => {
            let next: number;
            switch (event.key) {
              case 'ArrowLeft': next = (index + visible.length - 1) % visible.length; break;
              case 'ArrowRight': next = (index + 1) % visible.length; break;
              case 'Home': next = 0; break;
              case 'End': next = visible.length - 1; break;
              default: return;
            }
            event.preventDefault();
            const target = visible[next].key;
            document.getElementById(`queue-tab-${target}`)?.focus();
            onChange(target);
          }}
          className="h-9 border-b-2 border-transparent px-2 text-sm hover:underline focus-visible:outline-2 focus-visible:-outline-offset-2 aria-selected:border-blue-600 aria-selected:font-semibold aria-selected:text-blue-700 sm:px-3 dark:aria-selected:border-blue-400 dark:aria-selected:text-blue-300">
          {label}<span className="ml-1 rounded-full bg-gray-100 px-1.5 py-0.5 text-xs tabular-nums dark:bg-gray-800">{counts?.[key] ?? '…'}</span>
        </button>
      ))}
    </div>
    <span className="ml-auto py-1 text-xs tabular-nums" aria-live="polite" aria-atomic="true">{range}</span>
  </div>;
}
