import type { DashboardSlaState } from '../../services/agent-dashboard.service';

function durationLabel(ms: number) {
  const minutes = Math.floor(Math.abs(ms) / 60_000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const unit = (n: number, name: string) => `${n} ${name}${n === 1 ? '' : 's'}`;
  if (days) return unit(days, 'day') + (hours % 24 ? ` ${unit(hours % 24, 'hour')}` : '');
  if (hours) return unit(hours, 'hour') + (minutes % 60 ? ` ${minutes % 60} min` : '');
  return minutes ? `${minutes} min` : '<1 min';
}

export function slaPresentation(state: DashboardSlaState, remainingMs: number | null) {
  const duration = remainingMs === null ? null : durationLabel(remainingMs);
  const left = duration ? ` · ${duration} left` : '';
  const labels: Record<DashboardSlaState, string> = {
    BREACHED: duration ? `${duration} overdue` : 'Overdue', DUE_SOON: `Due soon${left}`, ON_TRACK: `On track${left}`,
    PAUSED: duration ? `Paused · ${duration} remaining` : 'Paused', NO_SLA: 'No SLA', MET: 'Met SLA', MISSED: 'Missed SLA at resolution',
    NOT_APPLICABLE: 'Not applicable', UNKNOWN: 'SLA outcome unavailable',
  };
  const classes: Record<DashboardSlaState, string> = {
    BREACHED: 'text-red-700 bg-red-50', DUE_SOON: 'text-amber-800 bg-amber-50', ON_TRACK: 'text-emerald-700 bg-emerald-50',
    PAUSED: 'text-slate-700 bg-slate-100', NO_SLA: 'text-slate-600 bg-slate-100', MET: 'text-emerald-700 bg-emerald-50',
    MISSED: 'text-amber-800 bg-amber-50', NOT_APPLICABLE: 'text-slate-600 bg-slate-100', UNKNOWN: 'text-slate-700 bg-slate-100',
  };
  return { label: labels[state], className: classes[state] };
}
