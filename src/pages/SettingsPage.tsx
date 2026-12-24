import { RefreshCw, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { checkBackendHealth } from '../services/api';
import { normalizeApiOrigin, useAppStore } from '../stores/appStore';

export function SettingsPage() {
  const apiOrigin = useAppStore((s) => s.apiOrigin);
  const defaultApiOrigin = useAppStore((s) => s.defaultApiOrigin);
  const hasCustomApiOrigin = useAppStore((s) => s.hasCustomApiOrigin);
  const setApiOrigin = useAppStore((s) => s.setApiOrigin);
  const resetApiOrigin = useAppStore((s) => s.resetApiOrigin);
  const health = useAppStore((s) => s.backendHealth);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const pushToast = useAppStore((s) => s.pushToast);

  const [draftOrigin, setDraftOrigin] = useState(apiOrigin);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    setDraftOrigin(apiOrigin);
  }, [apiOrigin]);

  const handleSaveAndTest = async () => {
    const normalized = normalizeApiOrigin(draftOrigin);
    if (!normalized) {
      setUrlError('Enter a valid http:// or https:// origin (for example http://127.0.0.1:8000).');
      return;
    }
    setUrlError(null);
    setDraftOrigin(normalized);
    setApiOrigin(normalized);
    setChecking(true);
    const res = await checkBackendHealth(normalized);
    setChecking(false);
    pushToast({
      title:
        res.status === 'ok'
          ? 'Connected to Django backend'
          : res.status === 'degraded'
            ? 'Connected (degraded — Redis unreachable)'
            : res.status === 'error'
              ? `Backend responded with HTTP error${res.httpStatus ? ` (${res.httpStatus})` : ''}`
              : 'Backend unreachable',
      description:
        res.status === 'ok' || res.status === 'degraded'
          ? `Mode: ${res.execution_mode} · DB: ${res.database} · Redis: ${res.redis ?? 'n/a'}`
          : res.error,
      variant: res.status === 'ok' ? 'success' : 'warning',
    });
  };

  const handleReset = async () => {
    setUrlError(null);
    resetApiOrigin();
    setDraftOrigin(defaultApiOrigin);
    setChecking(true);
    const res = await checkBackendHealth(defaultApiOrigin);
    setChecking(false);
    pushToast({
      title: 'Reset to .env default URL',
      description:
        res.status === 'ok' || res.status === 'degraded'
          ? `Connected to ${defaultApiOrigin} (${res.status})`
          : res.error,
      variant: res.status === 'ok' ? 'success' : 'info',
    });
  };

  const statusText =
    health.status === 'ok'
      ? `Connected (${health.execution_mode ?? 'sync'} · DB: ${health.database ?? 'ok'} · Redis: ${health.redis ?? 'n/a'})`
      : health.status === 'degraded'
        ? `Degraded (${health.execution_mode ?? 'celery'} · DB: ${health.database ?? 'ok'} · Redis: ${health.redis ?? 'unreachable'})`
        : health.status === 'error'
          ? `Backend error${health.httpStatus ? ` (HTTP ${health.httpStatus})` : ''}`
          : 'Offline — Preview Mode';

  return (
    <DashboardLayout title="Settings">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="surface-card rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-[var(--fc-text)]">Django Backend Connection</h2>
          <p className="text-xs text-[var(--fc-text-muted)]">
            Point the frontend to your locally running Django 5.2 server. Trailing <span className="font-mono-tabular">/api</span> or <span className="font-mono-tabular">/api/v1</span> suffixes are stripped automatically to avoid duplicate prefixes.
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="url"
              value={draftOrigin}
              onChange={(e) => {
                setDraftOrigin(e.target.value);
                if (urlError) setUrlError(null);
              }}
              placeholder={defaultApiOrigin}
              className="flex-1 w-full px-3.5 py-2.5 sm:py-2 rounded-xl bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm font-mono-tabular min-h-[42px] sm:min-h-0 focus:outline-none focus:border-[#8B5CF6]"
            />
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSaveAndTest()}
                disabled={checking}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] active:bg-[#6D28D9] text-white text-xs font-semibold min-h-[42px] sm:min-h-0 disabled:opacity-60 shadow-sm"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
                <span>Save & Test</span>
              </button>
              {hasCustomApiOrigin && (
                <button
                  type="button"
                  onClick={() => void handleReset()}
                  disabled={checking}
                  className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl border border-[var(--fc-border-strong)] text-xs font-medium text-[var(--fc-text-muted)] hover:text-[var(--fc-text)] active:bg-[var(--fc-elevated)] min-h-[42px] sm:min-h-0 disabled:opacity-60"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset to .env</span>
                </button>
              )}
            </div>
          </div>
          {urlError && (
            <p className="text-xs text-[#DC2626] dark:text-[#F87171]">{urlError}</p>
          )}
          <div className="space-y-1 text-xs text-[var(--fc-text-muted)]">
            <p>
              Active URL: <span className="font-mono-tabular text-[var(--fc-text)]">{apiOrigin}</span>
              {hasCustomApiOrigin ? ' (saved override in browser storage)' : ' (from VITE_API_ORIGIN / default)'}
            </p>
            <p>
              .env default: <span className="font-mono-tabular text-[var(--fc-text)]">{defaultApiOrigin}</span>
            </p>
            <p>
              Current status: <span className="font-mono-tabular text-[var(--fc-text)]">{statusText}</span>
            </p>
            {health.status !== 'ok' && health.error && (
              <p className="text-[#DC2626] dark:text-[#F87171] font-mono-tabular pt-1">
                {health.error}
              </p>
            )}
          </div>
        </div>

        <div className="surface-card rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-[var(--fc-text)]">Appearance</h2>
          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            {(['dark', 'light'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTheme(t)}
                className={`px-4 py-2.5 sm:py-2 rounded-xl text-xs font-medium capitalize border transition-colors min-h-[42px] sm:min-h-0 flex items-center justify-center ${
                  theme === t
                    ? 'bg-[#8B5CF6]/16 border-[#8B5CF6]/50 text-[#7C3AED] dark:text-[#C4B5FD]'
                    : 'border-[var(--fc-border-strong)] text-[var(--fc-text-muted)] hover:text-[var(--fc-text)]'
                }`}
              >
                {t} Theme
              </button>
            ))}
          </div>
        </div>

        <div className="surface-card rounded-2xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-[var(--fc-text)]">Keyboard Shortcuts</h2>
          <dl className="divide-y divide-[var(--fc-border)] text-xs">
            {[
              ['⌘ / Ctrl + K', 'Open command palette'],
              ['Delete / Backspace', 'Delete selected canvas node or edge'],
              ['⌘ / Ctrl + Z', 'Undo canvas change'],
              ['⌘ / Ctrl + Shift + Z', 'Redo canvas change'],
              ['⌘ / Ctrl + S', 'Save workflow'],
            ].map(([k, desc]) => (
              <div key={k} className="py-2.5 flex justify-between gap-4">
                <dt className="font-mono-tabular text-[var(--fc-text)]">{k}</dt>
                <dd className="text-[var(--fc-text-muted)]">{desc}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </DashboardLayout>
  );
}
