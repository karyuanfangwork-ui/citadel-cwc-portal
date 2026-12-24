import { useTranslation } from 'react-i18next';
import React, { useState } from 'react';

type Env = 'local' | 'dev' | 'staging' | 'prod';

const STORAGE_KEY = 'env-banner-dismissed';

const resolveEnv = (): Env => {
  const raw = (import.meta.env.VITE_ENV as string | undefined)?.toLowerCase();
  if (raw === 'prod' || raw === 'production') return 'prod';
  if (raw === 'staging' || raw === 'stage') return 'staging';
  if (raw === 'dev' || raw === 'development') return 'dev';
  if (raw === 'local') return 'local';
  return import.meta.env.DEV ? 'local' : 'prod';
};

const STYLES: Record<Exclude<Env, 'prod'>, { bg: string; label: string }> = {
  local: { bg: 'bg-slate-700', label: 'LOCAL' },
  dev: { bg: 'bg-orange-600', label: 'DEV' },
  staging: { bg: 'bg-purple-700', label: 'STAGING' },
};

export const EnvironmentBanner: React.FC = () => {
  const env = resolveEnv();
  const { t } = useTranslation();
  const [dismissed, setDismissed] = useState(() => {
    try { return sessionStorage.getItem(STORAGE_KEY) === '1'; } catch { return false; }
  });

  if (env === 'prod' || dismissed) return null;

  const { bg, label } = STYLES[env];

  return (
    <div
      role="region"
      aria-label={`${label} environment notice`}
      className={`${bg} text-white text-xs font-semibold tracking-wide flex items-center justify-center gap-2 px-3 shrink-0`}
    >
      <span className="material-symbols-outlined text-base" aria-hidden="true">warning</span>
      <span className="min-w-0 break-words">{label} {t('environment.safety', 'ENVIRONMENT — changes do not affect production.')}</span>
      <button
        type="button"
        onClick={() => {
          try { sessionStorage.setItem(STORAGE_KEY, '1'); } catch { /* optional */ }
          setDismissed(true);
        }}
        aria-label={t('environment.dismiss', 'Dismiss environment banner')}
        className="grid size-6 shrink-0 place-items-center rounded hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white"
      >
        <span className="material-symbols-outlined text-base" aria-hidden="true">close</span>
      </button>
    </div>
  );
};

export default EnvironmentBanner;
