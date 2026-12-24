import { RefreshCw, ServerOff, CheckCircle2, Settings } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { checkBackendHealth } from '../services/api';
import { useAppStore } from '../stores/appStore';

export function BackendStatusBanner({ compact = false }: { compact?: boolean }) {
  const health = useAppStore((s) => s.backendHealth);
  const apiOrigin = useAppStore((s) => s.apiOrigin);
  const [checking, setChecking] = useState(false);

  const handleRecheck = async () => {
    setChecking(true);
    await checkBackendHealth();
    setChecking(false);
  };

  if (health.status === 'ok') {
    if (compact) {
      return (
        <div className="flex items-center gap-2 text-xs text-[#16A34A] dark:text-[#22C55E] whitespace-nowrap shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Django Connected</span>
          <span className="text-[var(--fc-text-subtle)]">·</span>
          <span className="text-[var(--fc-text-muted)] font-mono-tabular">{health.execution_mode ?? 'sync'}</span>
        </div>
      );
    }
    return null;
  }

  if (health.status === 'degraded') {
    if (compact) {
      return (
        <div className="flex items-center gap-2 text-xs text-[#B45309] dark:text-[#F59E0B] whitespace-nowrap shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Django Connected (Degraded)</span>
          <span className="text-[var(--fc-text-subtle)]">·</span>
          <span className="text-[var(--fc-text-muted)] font-mono-tabular">
            {health.execution_mode ?? 'celery'} · Redis unreachable
          </span>
        </div>
      );
    }
    return (
      <div className="px-3 sm:px-4 py-2 sm:py-2.5 border-b border-[var(--fc-border)] bg-[#F59E0B]/10 dark:bg-[#F59E0B]/8 text-[var(--fc-text)] flex flex-wrap items-center justify-between gap-2.5 text-xs">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
          <ServerOff className="w-4 h-4 text-[#B45309] dark:text-[#F59E0B] shrink-0" />
          <div className="leading-snug min-w-0">
            <span className="font-semibold whitespace-nowrap">Backend degraded</span>
            <span className="mx-1.5 text-[var(--fc-text-subtle)] hidden sm:inline">·</span>
            <span className="text-[var(--fc-text-muted)] hidden sm:inline">
              Django is online, but Redis is unreachable (mode: {health.execution_mode ?? 'celery'}). Async runs require Redis.
            </span>
            <span className="text-[var(--fc-text-muted)] text-[11px] block sm:hidden truncate">
              Redis unreachable ({health.execution_mode ?? 'celery'})
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={handleRecheck}
            disabled={checking}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 min-h-[34px] rounded-lg border border-[var(--fc-border-strong)] bg-[var(--fc-card)] hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 text-xs"
          >
            <RefreshCw className={`w-3 h-3 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'Checking' : 'Retry'}</span>
          </button>
          <Link
            to="/app/settings"
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 min-h-[34px] rounded-lg text-[var(--fc-text-muted)] hover:text-[var(--fc-text)] hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)] transition-colors whitespace-nowrap shrink-0 text-xs"
          >
            <Settings className="w-3 h-3" />
            <span className="hidden sm:inline">Settings</span>
          </Link>
        </div>
      </div>
    );
  }

  const isBackendError = health.status === 'error';

  return (
    <div className="px-3 sm:px-4 py-2 sm:py-2.5 border-b border-[var(--fc-border)] bg-[#F59E0B]/10 dark:bg-[#F59E0B]/8 text-[var(--fc-text)] flex flex-wrap items-center justify-between gap-2.5 text-xs">
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
        <ServerOff className="w-4 h-4 text-[#B45309] dark:text-[#F59E0B] shrink-0" />
        <div className="leading-snug min-w-0">
          <span className="font-semibold whitespace-nowrap">
            {isBackendError
              ? `Backend error${health.httpStatus ? ` (HTTP ${health.httpStatus})` : ''}`
              : 'Preview mode'}
          </span>
          <span className="mx-1.5 text-[var(--fc-text-subtle)] hidden sm:inline">·</span>
          <span className="text-[var(--fc-text-muted)] hidden sm:inline">
            {isBackendError
              ? health.error ?? `Django backend at ${apiOrigin} returned an error.`
              : `Django offline. Canvas drafting and templates work locally; execution is paused.`}
          </span>
          <span className="text-[var(--fc-text-muted)] text-[11px] block sm:hidden truncate">
            {isBackendError ? 'Connection error' : 'Local drafting active (runs paused)'}
          </span>
        </div>
      </div>
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={handleRecheck}
          disabled={checking}
          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 min-h-[34px] rounded-lg border border-[var(--fc-border-strong)] bg-[var(--fc-card)] hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)] transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 text-xs"
        >
          <RefreshCw className={`w-3 h-3 ${checking ? 'animate-spin' : ''}`} />
          <span>{checking ? 'Checking' : 'Retry'}</span>
        </button>
        <Link
          to="/app/settings"
          className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 min-h-[34px] rounded-lg text-[var(--fc-text-muted)] hover:text-[var(--fc-text)] hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)] transition-colors whitespace-nowrap shrink-0 text-xs"
        >
          <Settings className="w-3 h-3" />
          <span className="hidden sm:inline">Settings</span>
        </Link>
      </div>
    </div>
  );
}
