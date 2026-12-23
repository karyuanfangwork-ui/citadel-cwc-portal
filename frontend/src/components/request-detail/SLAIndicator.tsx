import React from 'react';
import { formatRequestDate } from '../../utils/requestDate';
import { isWorkflowTerminal } from './WorkflowStepper';

interface SLAIndicatorProps {
  slaDueAt: string | null | undefined;
  status: string;
  isFinal?: boolean;
  resolvedAt?: string | null;
  slaPausedAt?: string | null;
  slaPauseDurationMs?: number | bigint | null;
}

/**
 * Format milliseconds into a human-readable duration string (e.g., "12h 30m", "2d 5h").
 */
function formatDuration(ms: number): string {
  if (ms < 60_000) return '<1m';
  const hours = Math.floor(ms / (1000 * 60 * 60));
  const days = Math.floor(hours / 24);
  const remainingHours = hours % 24;
  const minutes = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));

  if (days > 0) {
    return `${days}d ${remainingHours}h${minutes ? ` ${minutes}m` : ''}`;
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  return `${minutes}m`;
}

const SLAIndicator: React.FC<SLAIndicatorProps> = ({
  slaDueAt,
  status,
  isFinal,
  resolvedAt,
  slaPausedAt,
  slaPauseDurationMs,
}) => {
  // The API already extends the deadline on resume. Never add prior pauses twice.
  const due = slaDueAt ? Date.parse(slaDueAt) : NaN;
  const hidden = !Number.isFinite(due) || !!resolvedAt || isWorkflowTerminal(status, isFinal);
  const [now, setNow] = React.useState(Date.now);
  React.useEffect(() => {
    if (hidden) return;
    const refresh = () => setNow(Date.now());
    refresh();
    const timer = window.setInterval(refresh, slaPausedAt ? 60_000 : 1000);
    return () => window.clearInterval(timer);
  }, [hidden, due, slaPausedAt]);

  if (hidden) return null;
  const pauseDuration = Number(slaPauseDurationMs ?? 0) || 0;
  if (slaPausedAt) {
    const pausedAt = Date.parse(slaPausedAt);
    const cumulativePauseMs = pauseDuration + Math.max(0, now - pausedAt);
    return (
      <div
        role="status"
        aria-label="SLA paused. Timer stopped for the current workflow status."
        className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2.5 rounded-lg text-xs bg-blue-50 text-blue-800 border border-blue-200"
      >
        <span className="material-symbols-outlined text-base" aria-hidden="true">pause_circle</span>
        <span className="font-bold tracking-wide">SLA PAUSED</span>
        <span className="font-normal">Timer stopped for the current workflow status.</span>
        {Number.isFinite(cumulativePauseMs) && (
          <span className="w-full pl-6">Total paused: {formatDuration(cumulativePauseMs)}</span>
        )}
      </div>
    );
  }

  const diffMs = due - now;
  const isBreached = diffMs < 0;
  const isWarning = diffMs < 86_400_000;
  const label = diffMs === 0 ? 'Due now'
    : `${formatDuration(Math.abs(diffMs))} ${isBreached ? 'overdue' : 'remaining'}`;

  return (
    <div className={`flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border px-3 py-2 text-xs ${
      isBreached ? 'bg-red-50 text-red-800 border-red-200' :
      isWarning ? 'bg-amber-50 text-amber-800 border-amber-200' :
      'bg-green-50 text-green-800 border-green-200'
    }`}>
      <span aria-hidden="true" className="material-symbols-outlined text-base">
        {isBreached ? 'error' : isWarning ? 'warning' : 'timer'}
      </span>
      <span className="font-bold">SLA: {label}</span>
      <span>Due: <time dateTime={slaDueAt ?? undefined}>{formatRequestDate(new Date(due))}</time></span>
      {pauseDuration > 0 && <span>Total paused: {formatDuration(pauseDuration)}</span>}
    </div>
  );
};

export default SLAIndicator;
