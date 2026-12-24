import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { STATUS_CONFIG } from '../constants';
import { useAuth, type User } from '../src/context/AuthContext';
import { useDashboardData, type RecentRequest } from '../src/hooks/useDashboardData';
import { buildNavLinks } from '../src/components/layout/navConfig';
import RequestPicker from '../src/components/dashboard/RequestPicker';
import WorkloadLinks from '../src/components/dashboard/WorkloadLinks';
import { stripHtml } from '../src/utils/format';
import './Dashboard.css';

const metrics = [
  { key: 'open', bucket: 'open', label: 'openRequests', icon: 'inbox' },
  { key: 'needsAction', bucket: 'needs-action', label: 'actionRequired', icon: 'assignment_late' },
  { key: 'completed', bucket: 'completed', label: 'completed', icon: 'task_alt' },
] as const;

function Icon({ name }: { name: string }) {
  return <span aria-hidden="true" className="material-symbols-outlined">{name}</span>;
}

function PanelState({ panel, label, blocks = 1 }: {
  panel: { state: string; retry: () => void }; label: string; blocks?: number;
}) {
  const { t } = useTranslation();
  const section = t(`dashboard.${label}`);
  if (panel.state === 'loading') return (
    <div role="status" className={`home-loading home-grid home-${label}`}>
      <span className="sr-only">{t('dashboard.loading', { section })}</span>
      {Array.from({ length: blocks }, (_, i) => <div key={i} aria-hidden="true" className="home-card motion-safe:animate-pulse" />)}
    </div>
  );
  return (
    <div role="alert" className="home-card flex flex-wrap items-center gap-3 p-4 text-sm">
      {label === 'totals' && <span aria-hidden="true">—</span>}
      {t(panel.state === 'denied' ? 'dashboard.denied' : 'dashboard.unavailable', { section })}
      {panel.state === 'error' && <button className="home-link" onClick={panel.retry}>{t('common.retry')}</button>}
    </div>
  );
}

function Timestamp({ value, updated = false }: { value: string; updated?: boolean }) {
  const { t, i18n } = useTranslation();
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const minutes = (date.getTime() - Date.now()) / 60000;
  const [factor, unit] = Math.abs(minutes) < 60 ? [1, 'minute'] as const
    : Math.abs(minutes) < 1440 ? [60, 'hour'] as const : [1440, 'day'] as const;
  const time = new Intl.RelativeTimeFormat(i18n.language, { numeric: 'auto' }).format(Math.trunc(minutes / factor), unit);
  return <time className="home-muted text-xs" dateTime={value} title={date.toLocaleString(i18n.language)}>
    {updated ? t('dashboard.updated', { time }) : time}
  </time>;
}

function RequestRow({ item }: { item: RecentRequest }) {
  const { t } = useTranslation();
  const config = Object.hasOwn(STATUS_CONFIG, item.status) ? STATUS_CONFIG[item.status as keyof typeof STATUS_CONFIG] : null;
  const reference = item.referenceNumber || item.id;
  return (
    <li className="home-row">
      <div className="min-w-0">
        <Link className="home-link" to={`/request/${encodeURIComponent(reference)}`}>{reference}</Link>
        <p className="font-semibold">{stripHtml(item.summary)}</p>
      </div>
      <span className="home-muted">{item.serviceDesk?.name}</span>
      <div>
        <span className="home-status">{config?.label || t('dashboard.unknown')}</span>
        <p className={item.needsMyAction ? 'home-review' : 'home-muted'}>
          {t(item.needsMyAction ? 'dashboard.review' : 'dashboard.details')}
        </p>
      </div>
      <Timestamp updated value={item.updatedAt} />
    </li>
  );
}

function PersonalDashboard({ user }: { user: User }) {
  const { t, i18n } = useTranslation();
  const { summary, announcements, desks, recent } = useDashboardData(user.id);
  const [picker, setPicker] = useState(false);
  const links = buildNavLinks(user).filter(link => link.show);
  const now = new Date();
  const hour = now.getHours();
  const period = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  const canStart = desks.state === 'ready' && desks.data.length > 0;
  const start = () => setPicker(true);
  return (
    <div className="workplace-home mx-auto w-full max-w-[1200px] space-y-6 px-4 py-6 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="home-muted text-xs font-semibold uppercase tracking-wider">
            {now.toLocaleDateString(i18n.language, { dateStyle: 'full' })}
          </p>
          <h1 className="mt-1 text-2xl font-extrabold">{t(`dashboard.${period}`, { name: user.firstName })}</h1>
          <p className="home-muted text-sm">{t('dashboard.help')}</p>
        </div>
        {canStart && <button className="home-primary" onClick={start} aria-haspopup="dialog">
          <Icon name="add" />{t('dashboard.newRequest')}
        </button>}
      </header>
      {picker && <RequestPicker open={picker} onClose={() => setPicker(false)} />}

      {announcements.state !== 'ready' ? <PanelState panel={announcements} label="announcements" /> :
        announcements.data.length > 0 && (
          <section aria-label={t('dashboard.announcements')} className="space-y-2 text-sm">
            {announcements.data.map(item => (
              <Link key={item.id} to={`/announcements?open=${encodeURIComponent(item.id)}`}
                className="home-card home-notice flex flex-wrap items-center gap-2 px-4 py-2" data-priority={item.priority}>
                {item.isPinned && <span><Icon name="push_pin" /><span className="sr-only">{t('dashboard.pinned')}</span></span>}
                {!item.isRead && <span className="home-status">{t('dashboard.unread')}</span>}
                <span className={`min-w-32 flex-1 ${item.isRead ? '' : 'font-bold'}`}>{item.title}</span>
                <span>{t(`dashboard.priority.${item.priority}`, { defaultValue: '' })}</span>
                {item.publishedAt && <Timestamp value={item.publishedAt} />}
              </Link>
            ))}
            <Link className="home-link" to="/announcements">{t('dashboard.allAnnouncements')}</Link>
          </section>
        )}

      {summary.state !== 'ready' ? <PanelState panel={summary} label="totals" blocks={3} /> : (
        <section aria-label={t('dashboard.totals')} className="home-grid home-totals">
          {metrics.map(({ key, bucket, label, icon }) => (
            <Link key={key} to={`/my-requests?view=created&bucket=${bucket}`}
              className="home-card flex items-center gap-3 px-4 py-3" data-tone={summary.data[key] ? key : undefined}>
              <span className="home-icon"><Icon name={icon} /></span>
              <div className="min-w-0 self-start">
                <strong className="block text-2xl leading-tight tabular-nums">{summary.data[key].toLocaleString(i18n.language)}</strong>
                <span className="block text-sm font-semibold">{t(`dashboard.${label}`)}</span>
                {key === 'needsAction' && <span className="home-muted block text-xs">{t('dashboard.included')}</span>}
              </div>
              <span aria-hidden="true" className="home-muted ml-auto">→</span>
            </Link>
          ))}
        </section>
      )}
      <WorkloadLinks />

      <section aria-labelledby="home-desks">
        <h2 id="home-desks" className="mb-3 text-lg font-bold">{t('dashboard.desks')}</h2>
        {desks.state !== 'ready' ? <PanelState panel={desks} label="desks" blocks={4} /> : !canStart ? (
          <p className="home-muted">{t('dashboard.noDesks')}</p>
        ) : (
          <div className="home-grid home-desks" data-count={desks.data.length}>
            {desks.data.map(desk => {
              const link = links.find(l => l.group === 'service-desks' && l.to === `/${desk.code.toLowerCase()}`);
              const body = <>
                <span className="flex items-center justify-between">
                  <span className="home-icon"><Icon name={link?.icon ?? 'help'} /></span>
                  <span className="home-muted text-lg" aria-hidden="true">→</span>
                </span>
                <span className="mt-2 block font-bold">{desk.name}</span>
                <span className="home-muted mt-1 block text-sm">{desk.description || t('dashboard.fallbackDesk')}</span>
              </>;
              const props = { className: 'home-card home-desk', 'data-tone': desk.code };
              return link ? <Link key={desk.id} to={link.to} {...props}>{body}</Link>
                : <button key={desk.id} onClick={start} aria-haspopup="dialog" {...props}>{body}</button>;
            })}
          </div>
        )}
      </section>

      <section aria-labelledby="home-recent">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="home-recent" className="text-lg font-bold">{t('dashboard.recentActivity')}</h2>
          <Link className="home-link" to="/my-requests?view=created&bucket=all">{t('dashboard.viewAll')}<span aria-hidden="true"> →</span></Link>
        </div>
        {recent.state !== 'ready' ? <PanelState panel={recent} label="recentActivity" /> : recent.data.length ? (
          <ul className="home-card">{recent.data.map(item => <RequestRow key={item.id} item={item} />)}</ul>
        ) : (
          <div className="home-card flex flex-wrap items-center justify-between gap-3 p-5">
            <div>
              <h3 className="font-bold">{t('dashboard.noRequests')}</h3>
              <p className="home-muted text-sm">{t('dashboard.empty')}</p>
            </div>
            {canStart && <button className="home-link" onClick={start} aria-haspopup="dialog">{t('dashboard.first')}</button>}
          </div>
        )}
      </section>
      {links.some(link => link.to === '/kb') && <Link className="home-link" to="/kb">{t('dashboard.knowledgeBase')}</Link>}
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  if (!user?.id) return null;
  const principal = JSON.stringify([user.tenantId, user.id, user.permissions, user.roles, user.departmentIds, user.agentTeam]);
  return <PersonalDashboard key={principal} user={user} />;
}
