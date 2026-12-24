import { useMutation, useQuery } from '@tanstack/react-query';
import { Globe, Layers, Loader2, Mail, Terminal, Webhook, CalendarClock } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { extractApiError, integrationApi } from '../services/api';
import { useAppStore } from '../stores/appStore';

const INTEGRATIONS: Array<{
  key?: 'gemini' | 'gmail_oauth2' | 'console_email' | 'http_ssrf';
  icon: typeof Layers;
  name: string;
  category: string;
  description: string;
  setup: string;
  link: string;
  linkLabel: string;
  testable?: 'gemini' | 'gmail_oauth2';
}> = [
  {
    key: 'gemini',
    testable: 'gemini',
    icon: Layers,
    name: 'Google Gemini API',
    category: 'AI',
    description: 'Official google-genai Python SDK for text generation, classification, summarization, extraction, and structured JSON output.',
    setup: 'Configure GEMINI_API_KEY in backend/.env or store a credential in the Credentials Vault.',
    link: '/app/credentials',
    linkLabel: 'Manage Credentials',
  },
  {
    key: 'gmail_oauth2',
    testable: 'gmail_oauth2',
    icon: Mail,
    name: 'Gmail API (OAuth2)',
    category: 'Communication',
    description: 'Send plain-text or HTML emails using OAuth2 refresh tokens on the Django backend.',
    setup: 'Optional for local testing. Use Email Notification (console backend) when OAuth is not configured.',
    link: '/app/credentials',
    linkLabel: 'Configure OAuth2',
  },
  {
    key: 'console_email',
    icon: Terminal,
    name: 'Django Console Email',
    category: 'Local Testing',
    description: 'Prints verification, password reset, and workflow email notifications straight to the Django terminal.',
    setup: 'Enabled automatically in local development with zero external credentials.',
    link: '/app/docs',
    linkLabel: 'View Test Guide',
  },
  {
    key: 'http_ssrf',
    icon: Globe,
    name: 'Generic REST API',
    category: 'HTTP',
    description: 'GET, POST, PUT, PATCH, and DELETE nodes with SSRF protection, DNS checks, redirect validation, and size bounds.',
    setup: 'Supports Bearer, Basic, and custom API key headers. Optional controlled local-dev allowlist.',
    link: '/app/workflows/new',
    linkLabel: 'Add HTTP Node',
  },
  {
    icon: Webhook,
    name: 'Inbound Webhooks',
    category: 'Trigger',
    description: 'Unique POST /api/v1/webhooks/{public_webhook_id}/ endpoints with HMAC signature checks and idempotency.',
    setup: 'Works locally via curl or PowerShell without public hosting.',
    link: '/app/webhooks',
    linkLabel: 'Open Webhooks',
  },
  {
    icon: CalendarClock,
    name: 'Celery Beat Scheduler',
    category: 'Scheduling',
    description: 'Cron-based recurring execution with Asia/Kolkata default timezone and duplicate protection.',
    setup: 'Requires local Redis, Celery worker, and Celery Beat processes (included in docker-compose.yml).',
    link: '/app/schedules',
    linkLabel: 'Open Schedules',
  },
];

export function IntegrationsPage() {
  const health = useAppStore((s) => s.backendHealth);
  const accessToken = useAppStore((s) => s.accessToken);
  const pushToast = useAppStore((s) => s.pushToast);
  const isConnected = (health.status === 'ok' || health.status === 'degraded') && Boolean(accessToken);

  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; detail: string }>>({});
  const [testingKey, setTestingKey] = useState<string | null>(null);

  const statusQuery = useQuery({
    queryKey: ['integrations-status'],
    queryFn: () => integrationApi.list(),
    enabled: isConnected,
  });

  const testMut = useMutation({
    mutationFn: (integration: 'gemini' | 'gmail_oauth2') => integrationApi.testConnection({ integration }),
    onMutate: (integration) => setTestingKey(integration),
    onSuccess: (res, integration) => {
      setTestResults((prev) => ({ ...prev, [integration]: { ok: res.ok, detail: res.detail } }));
      pushToast({
        title: res.ok ? 'Connection verified' : 'Connection check failed',
        description: res.detail,
        variant: res.ok ? 'success' : 'error',
      });
    },
    onError: (err, integration) => {
      const detail = extractApiError(err);
      setTestResults((prev) => ({ ...prev, [integration]: { ok: false, detail } }));
      pushToast({ title: 'Connection check failed', description: detail, variant: 'error' });
    },
    onSettled: () => setTestingKey(null),
  });

  const statusMap = new Map((statusQuery.data ?? []).map((item) => [item.key, item]));

  return (
    <DashboardLayout title="Integrations">
      <div className="max-w-[1280px] mx-auto space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-[var(--fc-text)]">Integrations</h2>
          <p className="text-sm text-[var(--fc-text-muted)] mt-1">
            {health.status === 'ok' || health.status === 'degraded'
              ? 'All integration handlers run server-side inside your Django backend.'
              : 'Preview catalog of backend integrations available when Django is running locally.'}
          </p>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {INTEGRATIONS.map((item) => {
            const Icon = item.icon;
            const liveStatus = item.key ? statusMap.get(item.key) : undefined;
            const result = item.testable ? testResults[item.testable] : undefined;
            const isTesting = item.testable ? testingKey === item.testable : false;

            return (
              <div key={item.name} className="surface-card rounded-2xl p-6 flex flex-col justify-between gap-5">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <Icon className="w-5 h-5 text-[#8B5CF6]" />
                    <span className="text-xs text-[var(--fc-text-subtle)]">
                      {liveStatus ? (liveStatus.configured ? 'Configured' : 'Not configured') : item.category}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-[var(--fc-text)]">{item.name}</h3>
                  <p className="mt-2 text-sm text-[var(--fc-text-muted)] leading-relaxed">{item.description}</p>
                  {result && (
                    <p
                      className={`mt-3 text-xs leading-relaxed ${
                        result.ok ? 'text-[#16A34A] dark:text-[#4ADE80]' : 'text-[#DC2626] dark:text-[#F87171]'
                      }`}
                    >
                      {result.detail}
                    </p>
                  )}
                </div>
                <div className="pt-4 border-t border-[var(--fc-border)] space-y-3">
                  <p className="text-xs text-[var(--fc-text-subtle)] leading-relaxed">{item.setup}</p>
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <Link
                      to={item.link}
                      className="inline-flex items-center min-h-[36px] text-xs font-semibold text-[#7C3AED] dark:text-[#A78BFA] hover:underline"
                    >
                      {item.linkLabel} →
                    </Link>
                    {item.testable && isConnected && (
                      <button
                        type="button"
                        disabled={isTesting}
                        onClick={() => testMut.mutate(item.testable!)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg border border-[var(--fc-border-strong)] bg-[var(--fc-card)] text-xs font-medium text-[var(--fc-text)] hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)] disabled:opacity-50"
                      >
                        {isTesting && <Loader2 className="w-3 h-3 animate-spin" />}
                        <span>Test Connection</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </DashboardLayout>
  );
}
