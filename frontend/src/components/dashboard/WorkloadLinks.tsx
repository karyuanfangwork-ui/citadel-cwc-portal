import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { approvalPath, useWorkLabels, useWorkload } from '../layout/Workload';

export default function WorkloadLinks() {
  const { approvals, queue, credit } = useWorkload();
  const labels = useWorkLabels();
  const { t } = useTranslation();
  if (!approvals && !queue && !credit) return null;
  const links = [
    ...(approvals ? [{ to: approvalPath, label: labels.approvals, source: approvals }] : []),
    ...(queue ? [{ to: '/agent', label: `${labels.assigned} · ${labels.range}`, source: queue }] : []),
    ...(credit ? [{ to: '/approvals?scope=credit', label: t('workload.credit', 'Credit approvals'), source: undefined }] : []),
  ];
  return <section aria-label={t('workload.title', 'My work')} className="flex flex-wrap gap-2 text-sm">
    {links.map(({ to, label, source }) => {
      const result = source?.result;
      return <div key={to} className="flex max-w-full flex-wrap items-center gap-2 rounded-cwc-md border border-gray-200 bg-white px-3 dark:border-gray-700 dark:bg-gray-900">
        {result === 'denied' ? <span className="py-2 text-text-secondary">{label}: <span>{t('workload.denied', 'Access denied')}</span></span> :
          <Link to={to} className="flex flex-wrap items-center gap-2 py-2 font-semibold text-brand-700 hover:underline focus-visible:ring-2 dark:text-blue-300">
            {label}
            {result === 'loading' && <span role="status">{t('workload.loading', 'Loading…')}</span>}
            {typeof result === 'object' && <>
              <strong className="min-w-6 rounded-full bg-surface-muted px-2 text-center tabular-nums text-text-primary">{result.total}</strong>
              {!!result.overdue && <span className="text-red-700 dark:text-red-300">{result.overdue} {t('workload.overdue', 'overdue')}</span>}
            </>}
            <span className="material-symbols-outlined text-base" aria-hidden="true">arrow_forward</span>
          </Link>}
        {result === 'error' && <span role="status">{t('workload.error', 'Unavailable')} <button type="button" className="underline" aria-label={`${t('workload.retry', 'Retry')} ${label}`} onClick={source?.retry}>{t('workload.retry', 'Retry')}</button></span>}
      </div>;
    })}
  </section>;
}
