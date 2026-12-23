import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { checkBackendHealth } from '../services/api';
import { useAppStore } from '../stores/appStore';

export function SettingsPage() {
  const apiOrigin = useAppStore((s) => s.apiOrigin);
  const setApiOrigin = useAppStore((s) => s.setApiOrigin);
  const health = useAppStore((s) => s.backendHealth);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const pushToast = useAppStore((s) => s.pushToast);

  const [draftOrigin, setDraftOrigin] = useState(apiOrigin);
  const [checking, setChecking] = useState(false);

  const handleSaveAndTest = async () => {
    setApiOrigin(draftOrigin);
    setChecking(true);
    const res = await checkBackendHealth(draftOrigin);
    setChecking(false);
    pushToast({
      title: res.status === 'ok' ? 'Connected to Django backend' : 'Backend unreachable',
      description: res.status === 'ok' ? `Mode: ${res.execution_mode} · DB: ${res.database}` : res.error,
      variant: res.status === 'ok' ? 'success' : 'warning',
    });
  };

  return (
    <DashboardLayout title="Settings">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="surface-card rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-[var(--fc-text)]">Django Backend Connection</h2>
          <p className="text-xs text-[var(--fc-text-muted)]">
            Point the frontend to your locally running Django 5.2 server (default: http://127.0.0.1:8000).
          </p>
          <div className="flex flex-wrap gap-2.5">
            <input
              type="url"
              value={draftOrigin}
              onChange={(e) => setDraftOrigin(e.target.value)}
              className="flex-1 min-w-[240px] px-3.5 py-2 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm font-mono-tabular"
            />
            <button
              type="button"
              onClick={() => void handleSaveAndTest()}
              disabled={checking}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-medium disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
              <span>Save & Test</span>
            </button>
          </div>
          <p className="text-xs text-[var(--fc-text-muted)]">
            Current status: <span className="font-mono-tabular text-[var(--fc-text)]">{health.status === 'ok' ? `Connected (${health.execution_mode})` : 'Offline — Preview Mode'}</span>
          </p>
        </div>

        <div className="surface-card rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-[var(--fc-text)]">Appearance</h2>
          <div className="flex items-center gap-2">
            {(['dark', 'light'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTheme(t)}
                className={`px-4 py-2 rounded-lg text-xs font-medium capitalize border transition-colors ${
                  theme === t
                    ? 'bg-[#8B5CF6]/16 border-[#8B5CF6]/50 text-[#7C3AED] dark:text-[#C4B5FD]'
                    : 'border-[var(--fc-border-strong)] text-[var(--fc-text-muted)]'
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
