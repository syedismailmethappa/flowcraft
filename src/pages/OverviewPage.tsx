import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Database,
  PlaySquare,
  Plus,
  ServerOff,
  Workflow,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { BUILTIN_TEMPLATES } from '../data/templates';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { dashboardApi, executionApi, workflowApi } from '../services/api';
import { useAppStore } from '../stores/appStore';

export function OverviewPage() {
  const health = useAppStore((s) => s.backendHealth);
  const accessToken = useAppStore((s) => s.accessToken);
  const localDrafts = useAppStore((s) => s.localDrafts);
  const isConnected = (health.status === 'ok' || health.status === 'degraded') && Boolean(accessToken);

  const statsQuery = useQuery({
    queryKey: ['dashboard-stats'],
    queryFn: () => dashboardApi.getStats(),
    enabled: isConnected,
  });

  const workflowsQuery = useQuery({
    queryKey: ['workflows', 'recent'],
    queryFn: () => workflowApi.list(),
    enabled: isConnected,
  });

  const executionsQuery = useQuery({
    queryKey: ['executions', 'recent'],
    queryFn: () => executionApi.list(),
    enabled: isConnected,
  });

  const stats = statsQuery.data;

  const kpis = [
    { label: 'Total Workflows', value: stats ? String(stats.total_workflows) : '—', sub: isConnected ? 'Database count' : 'Requires Django' },
    { label: 'Active Workflows', value: stats ? String(stats.active_workflows) : '—', sub: isConnected ? 'Webhook & schedule ready' : 'Requires Django' },
    { label: 'Total Executions', value: stats ? String(stats.total_executions) : '—', sub: stats ? `${stats.successful_executions} succeeded · ${stats.failed_executions} failed` : 'No connected data' },
    { label: 'Success Rate', value: stats?.success_rate !== null && stats?.success_rate !== undefined ? `${stats.success_rate.toFixed(1)}%` : '—', sub: stats?.avg_duration_ms ? `Avg ${(stats.avg_duration_ms / 1000).toFixed(2)}s` : 'Awaiting runs' },
    { label: 'Successful Runs', value: stats ? String(stats.successful_executions) : '—', sub: 'Completed DAGs' },
    { label: 'Failed Runs', value: stats ? String(stats.failed_executions) : '—', sub: 'Needs review' },
    { label: 'Avg Duration', value: stats?.avg_duration_ms ? `${stats.avg_duration_ms} ms` : '—', sub: 'Across recorded runs' },
    { label: 'AI Requests', value: stats ? String(stats.ai_requests) : '—', sub: 'Gemini node calls' },
  ];

  const pieData = stats
    ? [
        { name: 'Succeeded', value: stats.successful_executions, color: '#22C55E' },
        { name: 'Failed', value: stats.failed_executions, color: '#EF4444' },
      ].filter((d) => d.value > 0)
    : [];

  return (
    <DashboardLayout title="Overview">
      <div className="max-w-[1360px] mx-auto space-y-4 sm:space-y-6">
        {/* Welcome & Quick Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div>
            <h2 className="text-lg sm:text-xl font-semibold text-[var(--fc-text)]">Workspace Overview</h2>
            <p className="text-xs sm:text-sm text-[var(--fc-text-muted)] mt-0.5 sm:mt-1">
              {isConnected
                ? 'Live statistics from your Django database.'
                : `Preview mode active · ${localDrafts.length} local draft${localDrafts.length === 1 ? '' : 's'} saved in browser storage.`}
            </p>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
            <Link
              to="/app/templates"
              className="px-3.5 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-lg border border-[var(--fc-border-strong)] bg-[var(--fc-card)] hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)] text-xs font-medium text-[var(--fc-text)] transition-colors text-center whitespace-nowrap flex items-center justify-center shrink-0"
            >
              Browse Templates
            </Link>
            <Link
              to="/app/workflows/new"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-xl bg-gradient-to-r from-[#EA4B71] to-[#F5A623] hover:from-[#D63B61] hover:to-[#DF9112] text-white text-xs font-semibold shadow-[0_0_24px_-6px_rgba(234,75,113,0.68)] transition-all text-center whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Workflow</span>
            </Link>
          </div>
        </div>

        {/* KPI Grid with subtle 3D depth */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          {kpis.map((item, idx) => {
            const accents = ['#EA4B71', '#10B981', '#F5A623', '#FFB3C7', '#10B981', '#EF4444', '#F5A623', '#EA4B71'];
            const accent = accents[idx % accents.length];
            return (
              <div
                key={item.label}
                className="fc-card-3d surface-card dark:bg-[#10131B]/90 rounded-xl sm:rounded-2xl p-3.5 sm:p-5 flex flex-col justify-between relative overflow-hidden"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-8 -right-8 w-24 h-24 rounded-full opacity-0 dark:opacity-20 blur-2xl"
                  style={{ backgroundColor: accent }}
                />
                <p className="relative text-[11px] sm:text-xs text-[var(--fc-text-muted)] font-medium truncate">{item.label}</p>
                <p className="relative mt-1.5 sm:mt-2 text-xl sm:text-2xl font-semibold font-mono-tabular text-[var(--fc-text)] tracking-tight">
                  {statsQuery.isLoading ? (
                    <span className="inline-block w-16 h-6 rounded fc-skeleton" />
                  ) : (
                    item.value
                  )}
                </p>
                <p className="relative mt-0.5 sm:mt-1 text-[10px] sm:text-[11px] text-[var(--fc-text-subtle)] truncate">{item.sub}</p>
              </div>
            );
          })}
        </div>

        {/* Charts Row */}
        <div className="grid lg:grid-cols-3 gap-3.5 sm:gap-5">
          <div className="lg:col-span-2 fc-card-3d surface-card dark:bg-[#10131B]/90 rounded-xl sm:rounded-2xl p-4 sm:p-6">
            <div className="flex items-center justify-between gap-4 mb-3 sm:mb-5">
              <div>
                <h3 className="text-sm font-semibold text-[var(--fc-text)]">Execution Activity</h3>
                <p className="text-xs text-[var(--fc-text-muted)] mt-0.5">
                  Daily completed vs failed workflow runs
                </p>
              </div>
            </div>

            {stats && stats.daily_activity.length > 0 ? (
              <div className="h-[200px] sm:h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={stats.daily_activity} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                    <XAxis dataKey="date" tick={{ fill: '#94A3B8', fontSize: 10 }} />
                    <YAxis tick={{ fill: '#94A3B8', fontSize: 10 }} allowDecimals={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'var(--fc-card)',
                        border: '1px solid var(--fc-border-strong)',
                        borderRadius: '10px',
                        fontSize: '12px',
                      }}
                    />
                    <Area type="monotone" dataKey="succeeded" stackId="1" stroke="#22C55E" fill="#22C55E" fillOpacity={0.22} />
                    <Area type="monotone" dataKey="failed" stackId="1" stroke="#EF4444" fill="#EF4444" fillOpacity={0.22} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[180px] sm:h-[240px] flex flex-col items-center justify-center text-center px-4 border border-dashed border-[var(--fc-border-strong)] rounded-xl">
                <ServerOff className="w-6 h-6 text-[var(--fc-text-subtle)] mb-2" />
                <p className="text-sm font-medium text-[var(--fc-text)]">
                  {isConnected ? 'No executions recorded yet' : 'No backend execution history'}
                </p>
                <p className="text-xs text-[var(--fc-text-muted)] mt-1 max-w-sm">
                  {isConnected
                    ? 'Run a workflow to populate real execution charts.'
                    : 'Real database-derived charts appear once the Django backend is running and signed in.'}
                </p>
              </div>
            )}
          </div>

          <div className="fc-card-3d surface-card dark:bg-[#10131B]/90 rounded-xl sm:rounded-2xl p-4 sm:p-6 flex flex-col justify-between">
            <div>
              <h3 className="text-sm font-semibold text-[var(--fc-text)]">Outcome Distribution</h3>
              <p className="text-xs text-[var(--fc-text-muted)] mt-0.5 mb-3 sm:mb-5">
                Success vs failure breakdown
              </p>
            </div>
            {pieData.length > 0 ? (
              <div className="space-y-3">
                <div className="h-[170px] sm:h-[200px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={46} outerRadius={72} paddingAngle={3}>
                        {pieData.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                {/* Clear visual legend for mobile touch users */}
                <div className="flex items-center justify-around text-xs font-medium pt-2 border-t border-[var(--fc-border)]">
                  <div className="flex items-center gap-1.5 text-[var(--fc-text)]">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#22C55E]" />
                    <span>Succeeded ({stats?.successful_executions ?? 0})</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[var(--fc-text)]">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#EF4444]" />
                    <span>Failed ({stats?.failed_executions ?? 0})</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="h-[180px] sm:h-[240px] flex flex-col items-center justify-center text-center px-4 border border-dashed border-[var(--fc-border-strong)] rounded-xl">
                <Database className="w-6 h-6 text-[var(--fc-text-subtle)] mb-2" />
                <p className="text-xs text-[var(--fc-text-muted)]">
                  Distribution populates automatically from recorded executions.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Lower Split: Recent Workflows & Popular Templates */}
        <div className="grid lg:grid-cols-2 gap-3.5 sm:gap-5">
          <div className="fc-card-3d surface-card dark:bg-[#10131B]/90 rounded-xl sm:rounded-2xl p-4 sm:p-6">
            <div className="flex items-center justify-between mb-3 sm:mb-4">
              <h3 className="text-sm font-semibold text-[var(--fc-text)]">
                {isConnected ? 'Recent Workflows' : 'Local Preview Drafts'}
              </h3>
              <Link to="/app/workflows" className="text-xs font-medium text-[#EA4B71] dark:text-[#FFB3C7] hover:underline p-1">
                View all
              </Link>
            </div>

            {isConnected ? (
              (workflowsQuery.data ?? []).length === 0 ? (
                <p className="text-xs text-[var(--fc-text-muted)] py-8 text-center">
                  No workflows saved yet. Create one or clone a template.
                </p>
              ) : (
                <div className="divide-y divide-[var(--fc-border)]">
                  {(workflowsQuery.data ?? []).slice(0, 5).map((wf) => (
                    <Link
                      key={wf.id}
                      to={`/app/workflows/${wf.id}`}
                      className="flex items-center justify-between gap-3 py-3 px-2 sm:px-3 min-h-[48px] hover:bg-[var(--fc-elevated)]/40 active:bg-[var(--fc-elevated)] rounded-xl transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[var(--fc-elevated)] text-[var(--fc-text-muted)] flex items-center justify-center shrink-0">
                          <Workflow className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[var(--fc-text)] truncate">{wf.name}</p>
                          <p className="text-[11px] text-[var(--fc-text-muted)]">
                            {wf.node_count} nodes · {wf.status}
                          </p>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-[var(--fc-text-subtle)] shrink-0" />
                    </Link>
                  ))}
                </div>
              )
            ) : localDrafts.length === 0 ? (
              <div className="py-8 text-center">
                <Workflow className="w-6 h-6 text-[var(--fc-text-subtle)] mx-auto mb-2" />
                <p className="text-xs text-[var(--fc-text-muted)]">
                  Drafts you save in preview mode will appear here for quick editing.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[var(--fc-border)]">
                {localDrafts.slice(0, 5).map((wf) => (
                  <Link
                    key={wf.id}
                    to={`/app/workflows/${wf.id}`}
                    className="flex items-center justify-between gap-3 py-3 px-2 sm:px-3 min-h-[48px] hover:bg-[var(--fc-elevated)]/40 active:bg-[var(--fc-elevated)] rounded-xl transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[var(--fc-elevated)] text-[var(--fc-text-muted)] flex items-center justify-center shrink-0">
                        <Workflow className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--fc-text)] truncate">{wf.name}</p>
                        <p className="text-[11px] text-[var(--fc-text-muted)]">
                          {wf.nodes.length} nodes · Local draft
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[var(--fc-text-subtle)] shrink-0" />
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="fc-card-3d surface-card dark:bg-[#10131B]/90 rounded-xl sm:rounded-2xl p-4 sm:p-6">
            <div className="flex items-center justify-between mb-3 sm:mb-4">
              <h3 className="text-sm font-semibold text-[var(--fc-text)]">
                {isConnected ? 'Recent Executions' : 'Quick-Start Templates'}
              </h3>
              <Link
                to={isConnected ? '/app/executions' : '/app/templates'}
                className="text-xs font-medium text-[#EA4B71] dark:text-[#FFB3C7] hover:underline p-1"
              >
                View all
              </Link>
            </div>
            {isConnected ? (
              (executionsQuery.data ?? []).length === 0 ? (
                <div className="py-8 text-center">
                  <PlaySquare className="w-6 h-6 text-[var(--fc-text-subtle)] mx-auto mb-2" />
                  <p className="text-xs text-[var(--fc-text-muted)]">No executions yet.</p>
                </div>
              ) : (
                <div className="divide-y divide-[var(--fc-border)]">
                  {(executionsQuery.data ?? []).slice(0, 5).map((ex) => (
                    <Link
                      key={ex.id}
                      to={`/app/executions?id=${ex.id}`}
                      className="flex items-center justify-between gap-3 py-3 px-2 sm:px-3 min-h-[48px] rounded-xl hover:bg-[var(--fc-elevated)]/40 active:bg-[var(--fc-elevated)] transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[var(--fc-elevated)] text-[var(--fc-text-muted)] flex items-center justify-center shrink-0">
                          <PlaySquare className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[var(--fc-text)] truncate">{ex.workflow_name}</p>
                          <p className="text-[11px] text-[var(--fc-text-muted)] font-mono-tabular">
                            <span className={`capitalize ${ex.status === 'completed' ? 'text-[#16A34A] dark:text-[#22C55E]' : ex.status === 'failed' ? 'text-[#DC2626] dark:text-[#EF4444]' : ''}`}>
                              {ex.status}
                            </span>{' '}
                            · {ex.duration_ms ?? 0} ms
                          </p>
                        </div>
                      </div>
                      <span className="text-[11px] text-[var(--fc-text-subtle)] shrink-0">{ex.trigger_type}</span>
                    </Link>
                  ))}
                </div>
              )
            ) : (
              <div className="divide-y divide-[var(--fc-border)]">
                {BUILTIN_TEMPLATES.slice(0, 4).map((tpl) => (
                  <Link
                    key={tpl.id}
                    to={`/app/templates?preview=${tpl.slug}`}
                    className="flex items-center justify-between gap-3 py-3 px-2 sm:px-3 min-h-[48px] rounded-xl hover:bg-[var(--fc-elevated)]/40 active:bg-[var(--fc-elevated)] transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[var(--fc-elevated)] text-[var(--fc-text-muted)] flex items-center justify-center shrink-0">
                        <Workflow className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--fc-text)] truncate">{tpl.name}</p>
                        <p className="text-[11px] text-[var(--fc-text-muted)]">
                          {tpl.category} · {tpl.nodes.length} nodes
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[var(--fc-text-subtle)] shrink-0" />
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* System Health & Integration Readiness */}
        <div className="surface-card rounded-xl sm:rounded-2xl p-4 sm:p-6 grid md:grid-cols-2 gap-5 sm:gap-6">
          <div>
            <h3 className="text-sm font-semibold text-[var(--fc-text)]">System Health</h3>
            <dl className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between py-1.5 border-b border-[var(--fc-border)]">
                <dt className="text-[var(--fc-text-muted)]">Django API</dt>
                <dd className="font-mono-tabular text-[var(--fc-text)]">
                  {health.status === 'ok'
                    ? 'Connected'
                    : health.status === 'degraded'
                      ? 'Degraded (Redis unreachable)'
                      : health.status === 'error'
                        ? `Error${health.httpStatus ? ` (HTTP ${health.httpStatus})` : ''}`
                        : 'Offline (Preview Mode)'}
                </dd>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[var(--fc-border)]">
                <dt className="text-[var(--fc-text-muted)]">Database</dt>
                <dd className="font-mono-tabular text-[var(--fc-text)]">
                  {stats?.system_health.database ?? health.database ?? 'Not connected'}
                </dd>
              </div>
              <div className="flex justify-between py-1.5">
                <dt className="text-[var(--fc-text-muted)]">Execution Mode</dt>
                <dd className="font-mono-tabular text-[var(--fc-text)]">
                  {stats?.system_health.execution_mode ?? health.execution_mode ?? 'Unavailable'}
                </dd>
              </div>
            </dl>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-[var(--fc-text)]">Integrations</h3>
            <div className="mt-3 space-y-2 text-xs">
              {(stats?.integration_status ?? [
                { name: 'Google Gemini API', key: 'gemini', configured: false, note: 'Check Django backend' },
                { name: 'Gmail OAuth2', key: 'gmail', configured: false, note: 'Optional (console fallback)' },
                { name: 'Redis / Celery', key: 'redis', configured: false, note: 'Optional for local sync tests' },
              ]).map((item) => (
                <div key={item.key} className="flex items-center justify-between py-1.5 border-b last:border-b-0 border-[var(--fc-border)]">
                  <span className="text-[var(--fc-text)]">{item.name}</span>
                  <span className="text-[var(--fc-text-muted)]">{item.configured ? 'Configured' : item.note}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
