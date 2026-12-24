import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { NavLinkConfig } from './navConfig';
import { approvalPath, useWorkLabels, useWorkload } from './Workload';

type Props = {
  navLinks: NavLinkConfig[];
  isActive: (path: string) => boolean;
  expanded?: boolean;
  onClose?: () => void;
};

function Disclosure({ storageKey, active, label, expanded, children }: React.PropsWithChildren<{
  storageKey: string; active: boolean; label: string; expanded: boolean;
}>) {
  const id = React.useId();
  const read = () => {
    try { return localStorage.getItem(storageKey) !== 'closed'; } catch { return true; }
  };
  const [preferred, setPreferred] = React.useState(read);
  React.useEffect(() => {
    const sync = () => setPreferred(read());
    window.addEventListener('cwc-nav-change', sync);
    return () => window.removeEventListener('cwc-nav-change', sync);
  }, [storageKey]);
  const open = active || preferred;
  const toggle = () => {
    if (active) return;
    setPreferred(!open);
    try {
      localStorage.setItem(storageKey, open ? 'closed' : 'open');
      window.dispatchEvent(new Event('cwc-nav-change'));
    } catch { /* In-memory preference still works. */ }
  };
  return <>
    <button type="button" aria-controls={id} aria-label={label} title={label} aria-expanded={open} aria-disabled={active} onClick={toggle}
      className={`flex w-full items-center px-4 py-2 text-xs font-bold uppercase tracking-wide text-text-secondary hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-inset ${expanded ? 'justify-between' : 'justify-center'}`}>
      {expanded && label}
      <span aria-hidden="true" className="material-symbols-outlined text-base">{open ? 'expand_less' : 'expand_more'}</span>
    </button>
    <div id={id} hidden={!open}>{children}</div>
  </>;
}

export default function NavigationGroups({ navLinks, isActive, expanded = true, onClose }: Props) {
  const { account, approvals, queue, credit } = useWorkload();
  const labels = useWorkLabels();
  const { t } = useTranslation();
  const { search, pathname } = useLocation();
  const scoped = pathname === '/approvals' && !!approvals && (!credit || new URLSearchParams(search).get('scope') === 'itsm');
  const headings = {
    primary: t('nav.main', 'Main'), 'service-desks': t('nav.serviceDesks', 'Service Desks'),
    tools: t('nav.tools', 'Tools'), admin: t('nav.admin', 'Admin'),
  };
  return <div>
    {(['primary', 'service-desks', 'tools', 'admin'] as const).map(group => {
      const links = navLinks.filter(item => item.show && item.group === group);
      if (!links.length) return null;
      const items = links.flatMap(link => {
        if (link.to !== '/approvals' || !approvals) return [link];
        const serviceDesk = { ...link, to: approvalPath, label: labels.approvals, icon: 'fact_check' };
        return credit ? [link, serviceDesk] : [serviceDesk];
      }).map(({ to, label, icon }) => {
        const active = to === approvalPath ? scoped : isActive(to) && !(to === '/approvals' && scoped);
        const result = to === approvalPath ? approvals?.result : to === '/agent' ? queue?.result : undefined;
        const total = typeof result === 'object' ? result.total : 0;
        const name = to === '/agent' && total ? `${label} · ${labels.assigned} · ${labels.range}` : label;
        const title = total ? `${name}: ${total}` : name;
        return <Link key={to} to={to} onClick={onClose} title={title} aria-label={title} aria-current={active ? 'page' : undefined}
          className={`relative flex items-center gap-2 rounded-cwc-md text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-inset ${
            onClose ? 'px-4 py-3' : `mx-2 my-0.5 min-h-9 py-1 ${expanded ? 'px-2' : 'justify-center'}`
          } ${active ? 'bg-surface-muted text-brand-700 border-l-2 border-brand-700' : 'text-text-secondary hover:bg-surface-muted border-l-2 border-transparent'}`}>
          <span aria-hidden="true" className="material-symbols-outlined shrink-0 text-lg">{icon}</span>
          {expanded && <span className="min-w-0 break-words">{label}
            {to === '/agent' && total > 0 && <small className="block">{labels.assigned} · {labels.range}</small>}
          </span>}
          {total > 0 && <span aria-hidden="true" className={`rounded-full bg-brand-700 px-1.5 text-xs text-surface ${expanded ? 'ml-auto' : 'absolute top-0 right-0'}`}>{total > 99 ? '99+' : total}</span>}
        </Link>;
      });
      const key = `cwc-nav:${account}:${group}`;
      if (group === 'tools' || group === 'admin') return <Disclosure key={key} storageKey={key} active={links.some(link => isActive(link.to))} label={headings[group]} expanded={expanded}>{items}</Disclosure>;
      return <div key={group} className="mb-1">
        {expanded && <p className="px-4 pt-3 pb-1 text-xs font-bold uppercase tracking-wide text-text-secondary">{headings[group]}</p>}
        {items}
      </div>;
    })}
  </div>;
}
