import React from 'react';
import { Link } from 'react-router-dom';
import NavigationGroups from './NavigationGroups';
import { useTranslation } from 'react-i18next';
import type { NavLinkConfig } from './navConfig';

type LeftRailProps = {
  navLinks: NavLinkConfig[];
  isActive: (path: string) => boolean;
  className?: string;
};

export default function LeftRail({ navLinks, isActive, className = '' }: LeftRailProps) {
  const [hoverExpanded, setHoverExpanded] = React.useState(false);
  const [pinned, setPinned] = React.useState(() => {
    try { return localStorage.getItem('cwc-sidebar-pinned') === 'true'; } catch { return false; }
  });
  const { t } = useTranslation();
  const [focused, setFocused] = React.useState(false);
  const [more, setMore] = React.useState(false);
  const expanded = pinned || hoverExpanded || focused;
  const pinLabel = pinned ? t('nav.unpinSidebar', 'Unpin sidebar') : t('nav.pinSidebar', 'Pin sidebar');
  const nav = React.useRef<HTMLElement>(null);
  const measure = React.useCallback(() => {
    const el = nav.current;
    setMore(!!el && el.scrollHeight - el.scrollTop > el.clientHeight + 1);
  }, []);
  React.useLayoutEffect(() => {
    const el = nav.current!;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    observer.observe(el.firstElementChild!);
    measure();
    return () => observer.disconnect();
  }, [measure]);

  return (
    <aside
      onMouseEnter={() => setHoverExpanded(true)} onMouseLeave={() => setHoverExpanded(false)}
      onFocus={event => { if (event.target.matches(':focus-visible')) setFocused(true); }}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
      className={`hidden lg:flex flex-col h-screen bg-surface border-r border-cwc-border motion-safe:transition-[width] duration-200 z-30 shrink-0 ${expanded ? 'w-60' : 'w-16'} ${className}`}
    >
      {/* Brand */}
      <Link to="/" aria-label="Citadel Workplace Connect" className="flex items-center gap-3 px-3 border-b border-cwc-border flex-shrink-0 hover:bg-surface-muted transition-colors py-3">
        <div className="bg-brand-700 p-1.5 rounded-cwc-md text-surface flex-shrink-0">
          <span className="material-symbols-outlined block text-lg" aria-hidden="true">corporate_fare</span>
        </div>
        <span
          className={`leading-tight transition-all duration-200 ${
            expanded ? 'opacity-100 w-auto' : 'opacity-0 w-0'
          }`}
        >
          <span className="block text-sm font-bold text-text-primary leading-none">Citadel</span>
          <span className="block text-[11px] font-semibold text-text-secondary leading-none mt-0.5">Workplace Connect</span>
        </span>
      </Link>

      <div className="relative min-h-0 flex-1">
        <nav ref={nav} onScroll={measure}
          onFocus={event => event.target.scrollIntoView?.({ block: 'nearest' })} className="h-full overflow-y-auto overscroll-contain scroll-pb-6 pb-6 pt-2" aria-label={t('nav.mainNavigation', 'Main navigation')}>
          <NavigationGroups navLinks={navLinks} isActive={isActive} expanded={expanded} />
        </nav>
        {more && <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 flex h-5 items-center justify-center bg-surface text-xs font-medium text-text-secondary shadow-sm">
          {expanded && t('nav.moreBelow', 'More below')}<span className="material-symbols-outlined text-base">expand_more</span>
        </div>}
      </div>
      <div className="shrink-0 border-t border-gray-100 px-2 py-1.5">
        <button type="button" aria-pressed={pinned} aria-label={pinLabel} title={pinLabel}
          onClick={() => {
            setPinned(!pinned);
            try { localStorage.setItem('cwc-sidebar-pinned', String(!pinned)); } catch { /* optional */ }
          }}
          className="flex items-center justify-center gap-2 w-full rounded-cwc-md text-sm font-medium min-h-9 focus-visible:ring-2 text-text-secondary hover:bg-surface-muted aria-pressed:text-brand-700">
          <span aria-hidden="true" className={`material-symbols-outlined text-lg ${pinned ? '' : 'rotate-45'}`}>push_pin</span>
          {expanded && pinLabel}
        </button>
      </div>
    </aside>
  );
}
