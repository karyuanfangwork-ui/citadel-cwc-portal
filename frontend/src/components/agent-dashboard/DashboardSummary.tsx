import type { AgentDashboardResponse } from '../../services/agent-dashboard.service';

interface Props {
  data: AgentDashboardResponse;
  loading: boolean;
  active?: 'open' | 'DUE_SOON' | 'BREACHED';
  onOpen: () => void;
  onDueSoon: () => void;
  onBreached: () => void;
}

export function DashboardSummary({ data, loading, active, onOpen, onDueSoon, onBreached }: Props) {
  const { open, dueSoon, breached, avgResolutionHours, resolutionSampleSize } = data.metrics;
  const metrics = [
    { key: 'open', label: 'Open tickets', value: open, action: onOpen, icon: 'inbox', color: 'text-blue-700 dark:text-blue-300' },
    { key: 'DUE_SOON', label: 'Due soon', value: dueSoon, action: onDueSoon, icon: 'schedule', color: 'text-amber-800 dark:text-amber-300' },
    { key: 'BREACHED', label: 'SLA breached', value: breached, action: onBreached, icon: 'warning', color: 'text-red-700 dark:text-red-300' },
  ];
  const hasAverage = resolutionSampleSize > 0 && avgResolutionHours !== null;
  return <section aria-label="Work summary" className="grid grid-cols-2 gap-2 text-gray-900 sm:grid-cols-4 dark:text-gray-100">
    {metrics.map((metric) => (
      <button key={metric.key} type="button" onClick={metric.action} aria-pressed={active === metric.key}
        className="rounded-lg border border-gray-200 bg-white px-2 py-2 text-left hover:border-blue-500 focus-visible:outline-2 focus-visible:outline-blue-600 aria-pressed:border-blue-600 aria-pressed:bg-blue-50 aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-blue-600 lg:px-4 dark:border-gray-700 dark:bg-gray-900 dark:focus-visible:outline-blue-300 dark:aria-pressed:border-blue-400 dark:aria-pressed:bg-blue-950 dark:aria-pressed:ring-blue-400">
        <span className="flex items-center justify-between gap-1 text-sm font-medium">
          <span className="sr-only">View</span><span>{metric.label}</span>
          <span aria-hidden="true" className="material-symbols-outlined !text-base">arrow_forward</span>
        </span>
        <span className="flex flex-wrap items-center gap-x-1">
          <span className={`flex items-center gap-1 text-xl font-semibold tabular-nums ${!loading && metric.value ? metric.color : ''}`}>
            {!loading && metric.value > 0 && <span aria-hidden="true" className="material-symbols-outlined !text-lg">{metric.icon}</span>}
            {loading ? '—' : metric.value}
          </span>
          {metric.key === 'DUE_SOON' && <span className="text-xs text-gray-600 dark:text-gray-300">Within 24 hours</span>}
        </span>
      </button>
    ))}
    <div className="rounded-lg border border-gray-200 bg-white px-2 py-2 lg:px-4 dark:border-gray-700 dark:bg-gray-900">
      <span className="block text-sm font-medium">Avg resolution</span>
      <div className="flex flex-wrap items-center gap-x-2">
        <span className="text-xl font-semibold tabular-nums">{!loading && hasAverage ? `${avgResolutionHours.toFixed(1)}h` : '—'}</span>
        {!loading && <span className="text-xs text-gray-600 dark:text-gray-300">{hasAverage
          ? `${resolutionSampleSize} resolved · 30 days` : 'No resolutions in 30 days'}</span>}
      </div>
    </div>
  </section>;
}
