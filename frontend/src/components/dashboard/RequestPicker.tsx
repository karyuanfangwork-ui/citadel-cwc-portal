import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../context/AuthContext';
import searchService, { searchScope, type CatalogueService } from '../../services/search.service';
import Modal from '../ui/Modal';
import ServiceLink from './ServiceLink';

type Props = { open: boolean; onClose: () => void };

export default function RequestPicker({ open, onClose }: Props) {
  const { user } = useAuth();
  const { t } = useTranslation();
  const input = React.useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!open || !user) return;
    // Modal captures the opener and focuses its panel in the first frame.
    const frame = requestAnimationFrame(() => input.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open, user?.id]);
  if (!open || !user) return null;
  return (
    <Modal isOpen title={t('discovery.new', 'New Request')} size="xl" onClose={onClose}>
      <PickerContent key={searchScope(user)} input={input} onClose={onClose} />
    </Modal>
  );
}

function PickerContent({ onClose, input }: Pick<Props, 'onClose'> & { input: React.Ref<HTMLInputElement> }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const label = t('discovery.find', 'Search desks, categories or services');
  return (
    <div className="space-y-3 text-text-primary">
      <input ref={input} type="search" aria-label={label} placeholder={label} value={query}
        onChange={event => setQuery(event.target.value)}
        className="w-full rounded-cwc-md border border-cwc-border bg-surface p-3 focus-visible:ring-2 focus-visible:ring-brand-700" />
      <p className="text-sm text-text-secondary">{t('discovery.hint', 'Open a category, then confirm the request type in the form.')}</p>
      <Matches key={query.trim()} query={query.trim()} onClose={onClose} />
    </div>
  );
}

function Matches({ query, onClose }: { query: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<CatalogueService[]>([]);
  const [offset, setOffset] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<'loading' | 'error' | 'more' | 'done'>('loading');
  useEffect(() => {
    const controller = new AbortController();
    setState('loading');
    const timer = setTimeout(async () => {
      try {
        const page = await searchService.services(query, offset, controller.signal);
        if (controller.signal.aborted) return;
        setItems(previous => previous.concat(page.services));
        setState(page.hasMore ? 'more' : 'done');
      } catch {
        if (!controller.signal.aborted) setState('error');
      }
    }, query && !offset ? 200 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, offset, attempt]);

  return <>
    <ul className="space-y-2">
      {items.map(service => <li key={service.id}><ServiceLink service={service} onSelect={onClose} /></li>)}
    </ul>
    {state === 'loading' && <p role="status">{t('discovery.loading', 'Loading…')}</p>}
    {state === 'error' && <div role="alert">
      {t('discovery.unavailable', 'Unable to load services.')}{' '}
      <button className="underline" onClick={() => setAttempt(n => n + 1)}>{t('discovery.retry', 'Retry')}</button>
    </div>}
    {state === 'more' && <button className="p-2 underline" onClick={() => setOffset(items.length)}>{t('discovery.more', 'Show more services')}</button>}
    {state === 'done' && !items.length && <p role="status">{query
      ? t('discovery.none', 'No matching services. Try a desk name or a shorter keyword.')
      : t('discovery.support', 'No services are available to you. Contact your service desk administrator for access.')}</p>}
  </>;
}
