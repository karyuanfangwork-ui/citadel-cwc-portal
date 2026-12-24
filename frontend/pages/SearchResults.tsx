import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth, type User } from '../src/context/AuthContext';
import { isFeatureEnabled } from '../src/lib/featureFlags';
import searchService, { searchScope, type GlobalResults, type SearchResult } from '../src/services/search.service';
import { STATUS_CONFIG } from '../constants';
import { stripHtml } from '../src/utils/format';
import { hasPermission } from '../src/utils/permissions';
import ServiceLink from '../src/components/dashboard/ServiceLink';

export default function SearchResults() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const query = params.get('q')?.trim() ?? '';
  if (!user) return null;
  return <Results key={JSON.stringify([searchScope(user), query])} user={user} query={query} />;
}

const card = 'block rounded-cwc-md border border-cwc-border bg-surface p-3 hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-brand-700';

// Older deployments return a single array. Keep the same group permissions and
// construct internal routes from IDs rather than trusting arbitrary URLs.
function grouped(result: GlobalResults | SearchResult[]): GlobalResults {
  if (!Array.isArray(result)) return result;
  const groups: GlobalResults = { requests: [], articles: [], users: [] };
  for (const { id, type, title, excerpt, meta } of result) {
    if (type === 'request') groups.requests.push({ id, referenceNumber: meta?.ref || '', summary: title, description: excerpt, status: meta?.status || '' });
    if (type === 'article') groups.articles.push({ id, title, slug: id, content: excerpt });
    if (type === 'user') groups.users.push({ id, firstName: title, lastName: '', email: excerpt });
  }
  return groups;
}

function Results({ user, query }: { user: User; query: string }) {
  const { t } = useTranslation();
  const [data, setData] = useState<GlobalResults>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState('all');
  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    setFailed(false);
    searchService.search(query, controller.signal).then(result => {
      if (!controller.signal.aborted) setData(grouped(result));
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [query, attempt]);

  const showUsers = user.roles?.some(role => role === 'AGENT' || role === 'ADMIN');
  const showArticles = isFeatureEnabled('kb') && hasPermission(user, 'kb:manage');
  const groups = [
    { id: 'requests', title: t('discovery.requests', 'Requests'), rows: data?.requests?.map(item => (
      <li key={item.id}>
        <Link className={card} to={`/request/${encodeURIComponent(item.referenceNumber || item.id)}`}>
          <span className="block font-semibold">{stripHtml(item.summary || item.referenceNumber)}</span>
          <span className="text-sm text-text-secondary">{[item.referenceNumber, item.serviceDesk?.name, STATUS_CONFIG[item.status]?.label].filter(Boolean).join(' · ')}</span>
          {item.description && <p className="line-clamp-2 text-sm">{stripHtml(item.description)}</p>}
        </Link>
      </li>
    )) },
    { id: 'services', title: t('discovery.services', 'Services'), rows: data?.services?.map(item => (
      <li key={item.id}><ServiceLink service={item} /></li>
    )) },
    { id: 'articles', title: t('discovery.articles', 'Articles'), rows: showArticles ? data?.articles?.map(item => (
      <li key={item.id}>
        <Link className={card} to={`/kb/${encodeURIComponent(item.slug)}`}>
          <span className="block font-semibold">{item.title}</span>
          {item.content && <p className="line-clamp-2 text-sm">{stripHtml(item.content)}</p>}
        </Link>
      </li>
    )) : [] },
    { id: 'users', title: t('discovery.users', 'Users'), rows: showUsers ? data?.users?.map(item => (
      <li key={item.id} className="rounded-cwc-md border border-cwc-border bg-surface p-3">
        <span className="block font-semibold">{item.firstName} {item.lastName}</span>
        <span className="text-sm text-text-secondary">{[item.email, item.department].filter(Boolean).join(' · ')}</span>
      </li>
    )) : [] },
  ].filter(group => group.rows?.length);
  const filters = [{ id: 'all', title: t('discovery.all', 'All'), count: groups.reduce((n, group) => n + group.rows!.length, 0) },
    ...groups.map(group => ({ id: group.id, title: group.title, count: group.rows!.length }))];

  return (
    <div className="mx-auto max-w-4xl space-y-5 break-words px-4 py-8 text-text-primary">
      <h1 className="text-2xl font-bold">{t('discovery.results', 'Search Results')}{query && <>: “{query}”</>}</h1>
      {failed ? <div role="alert">
        {t('discovery.failure', 'Search is unavailable.')}{' '}
        <button className="underline" onClick={() => setAttempt(n => n + 1)}>{t('discovery.retry', 'Retry')}</button>
      </div> : query && !data ? <p role="status">{t('discovery.loading', 'Loading…')}</p> : !groups.length ? (
        <p role="status">{query ? t('discovery.empty', 'No results found. Try a shorter keyword, desk name or request reference.')
          : t('discovery.start', 'Enter a request reference or service name in the search box.')}</p>
      ) : <>
        <div className="flex flex-wrap gap-2">
          {filters.map(({ id, title, count }) => (
            <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}
              className="rounded-cwc-md border border-cwc-border px-3 py-2 text-sm hover:underline focus-visible:ring-2 focus-visible:ring-brand-700 aria-pressed:bg-brand-700 aria-pressed:text-white">
              {title} ({count})
            </button>
          ))}
        </div>
        {groups.filter(group => filter === 'all' || filter === group.id).map(group => (
          <section key={group.id} aria-labelledby={`results-${group.id}`}>
            <h2 id={`results-${group.id}`} className="mb-2 text-lg font-semibold">{group.title}</h2>
            <ul className="space-y-2">{group.rows}</ul>
          </section>
        ))}
      </>}
    </div>
  );
}
