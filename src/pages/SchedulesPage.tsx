import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Check, Copy, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Modal } from '../components/Modal';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { extractApiError, scheduleApi, workflowApi } from '../services/api';
import { normalizeApiOrigin, useAppStore } from '../stores/appStore';

export function SchedulesPage() {
  const health = useAppStore((s) => s.backendHealth);
  const apiOrigin = useAppStore((s) => s.apiOrigin);
  const defaultApiOrigin = useAppStore((s) => s.defaultApiOrigin);
  const accessToken = useAppStore((s) => s.accessToken);
  const pushToast = useAppStore((s) => s.pushToast);
  const isBackendReachable = health.status === 'ok' || health.status === 'degraded';
  const isConnected = isBackendReachable && Boolean(accessToken);
  const schedulerMode = isBackendReachable
    ? (health.scheduler_mode ?? (health.execution_mode === 'celery' ? 'celery' : 'disabled'))
    : 'disabled';
  const isExternalMode = isBackendReachable && schedulerMode === 'external';
  const isExternalConfigured = isExternalMode && Boolean(health.external_scheduler_configured);
  const isCeleryMode = isBackendReachable && schedulerMode === 'celery';
  const canAutoEnable = isCeleryMode || isExternalConfigured;
  const activeOrigin = normalizeApiOrigin(apiOrigin) ?? defaultApiOrigin;
  const externalDispatchUrl = `${activeOrigin}/api/v1/schedules/external-dispatch/`;
  const qc = useQueryClient();

  const [open, setOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [workflowId, setWorkflowId] = useState('');
  const [cron, setCron] = useState('*/5 * * * *');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [missedRunPolicy, setMissedRunPolicy] = useState<'skip' | 'run_once'>('skip');
  const [description, setDescription] = useState('');

  const handleCopyDispatchUrl = async () => {
    try {
      await navigator.clipboard.writeText(externalDispatchUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      pushToast({ title: 'Copy failed', description: 'Select and copy the endpoint URL manually.', variant: 'error' });
    }
  };

  const listQuery = useQuery({
    queryKey: ['schedules'],
    queryFn: () => scheduleApi.list(),
    enabled: isConnected,
  });

  const wfQuery = useQuery({
    queryKey: ['workflows'],
    queryFn: () => workflowApi.list(),
    enabled: isConnected,
  });

  const createMut = useMutation({
    mutationFn: () =>
      scheduleApi.create({
        workflow_id: workflowId,
        cron_expression: cron,
        timezone,
        description,
        is_enabled: canAutoEnable,
        missed_run_policy: missedRunPolicy,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['schedules'] });
      setOpen(false);
      pushToast({
        title: 'Schedule created',
        description: canAutoEnable
          ? isExternalConfigured
            ? 'Enabled for external cron triggers (POST /api/v1/schedules/external-dispatch/).'
            : undefined
          : isExternalMode
            ? 'Saved as disabled because EXTERNAL_SCHEDULER_SECRET is not configured on the backend.'
            : 'Saved as disabled because backend scheduling is currently turned off.',
        variant: 'success',
      });
    },
    onError: (err) => pushToast({ title: 'Create failed', description: extractApiError(err), variant: 'error' }),
  });

  const toggleMut = useMutation({
    mutationFn: ({ id, is_enabled }: { id: string; is_enabled: boolean }) => scheduleApi.toggle(id, is_enabled),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['schedules'] }),
    onError: (err) => pushToast({ title: 'Cannot update schedule', description: extractApiError(err), variant: 'error' }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => scheduleApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['schedules'] }),
  });

  const subtitleText = isExternalMode
    ? 'Default timezone is Asia/Kolkata. Schedules are triggered via the protected external HTTP endpoint (no Redis or Celery Beat required).'
    : isCeleryMode
      ? 'Default timezone is Asia/Kolkata. Scheduled runs are dispatched by Redis, Celery worker, and Celery Beat.'
      : 'Default timezone is Asia/Kolkata. Enable SCHEDULER_MODE=external (cron-job.org) or SCHEDULER_MODE=celery to run schedules automatically.';

  return (
    <DashboardLayout title="Schedules">
      <div className="max-w-[1200px] mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
          <div>
            <h2 className="text-xl font-semibold text-[var(--fc-text)]">Scheduled Workflows</h2>
            <p className="text-sm text-[var(--fc-text-muted)] mt-1">{subtitleText}</p>
          </div>
          <button
            type="button"
            disabled={!isConnected}
            onClick={() => setOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 min-h-[42px] sm:min-h-0 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-medium disabled:opacity-45 w-full sm:w-auto shrink-0"
          >
            <Plus className="w-3.5 h-3.5" /> New Schedule
          </button>
        </div>

        <div className="surface-card rounded-2xl p-4 space-y-2.5 text-xs text-[var(--fc-text-muted)]">
          {isExternalMode ? (
            <>
              <div className="font-medium text-[var(--fc-text)]">
                External HTTP Scheduler Mode (<span className="font-mono-tabular">SCHEDULER_MODE=external</span>)
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <code className="px-2.5 py-2 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border)] font-mono-tabular text-[var(--fc-text)] break-all text-[11px] sm:text-xs">
                  POST {externalDispatchUrl}
                </code>
                <button
                  type="button"
                  onClick={handleCopyDispatchUrl}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg border border-[var(--fc-border-strong)] bg-[var(--fc-card)] text-[var(--fc-text)] hover:bg-[var(--fc-sidebar)] active:bg-[var(--fc-elevated)] shrink-0 transition-colors"
                >
                  {copiedUrl ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedUrl ? 'Copied' : 'Copy URL'}</span>
                </button>
              </div>
              <p className="leading-relaxed">
                Configure your external cron job (e.g. cron-job.org) to send a <span className="font-mono-tabular">POST</span> request with header{' '}
                <span className="font-mono-tabular">X-FlowCraft-Scheduler-Secret: &lt;EXTERNAL_SCHEDULER_SECRET&gt;</span> and JSON body{' '}
                <span className="font-mono-tabular">{'{}'}</span>. Never place the secret in URL query parameters.
              </p>
              {isExternalConfigured ? (
                <p className="text-[var(--fc-text-subtle)]">
                  No Celery Worker or Celery Beat is running in this mode. On free-tier sleeping backends, cron triggers may experience cold-start delays before running due schedules.
                </p>
              ) : (
                <p className="text-[#D97706] dark:text-[#FBBF24]">
                  <span className="font-mono-tabular">EXTERNAL_SCHEDULER_SECRET</span> (16+ characters) is missing on the backend. New schedules will be saved disabled until the secret is configured.
                </p>
              )}
            </>
          ) : isCeleryMode ? (
            <div className="font-mono-tabular">celery -A config worker -l info · celery -A config beat -l info</div>
          ) : (
            <p className="text-[#D97706] dark:text-[#FBBF24]">
              Backend is running with <span className="font-mono-tabular">EXECUTION_MODE={health.execution_mode ?? 'sync'}</span> and{' '}
              <span className="font-mono-tabular">SCHEDULER_MODE=disabled</span>. New schedules are saved disabled and will not run automatically until external scheduling or Celery Beat is configured.
            </p>
          )}
        </div>

        {!isConnected ? (
          <div className="surface-card rounded-2xl p-12 text-center">
            <CalendarClock className="w-8 h-8 text-[var(--fc-text-subtle)] mx-auto mb-3" />
            <p className="text-sm text-[var(--fc-text-muted)]">Connect the Django backend to manage cron schedules.</p>
          </div>
        ) : (listQuery.data ?? []).length === 0 ? (
          <div className="surface-card rounded-2xl p-12 text-center">
            <CalendarClock className="w-8 h-8 text-[var(--fc-text-subtle)] mx-auto mb-3" />
            <p className="text-sm text-[var(--fc-text-muted)]">No schedules created yet.</p>
          </div>
        ) : (
          <>
            {/* Mobile Cards View (< sm) */}
            <div className="sm:hidden space-y-3">
              {(listQuery.data ?? []).map((sch) => (
                <div key={sch.id} className="surface-card rounded-xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[var(--fc-text)] truncate">{sch.workflow_name}</p>
                      {sch.description && (
                        <p className="text-xs text-[var(--fc-text-muted)] mt-0.5">{sch.description}</p>
                      )}
                      {sch.last_error && (
                        <p className="text-[11px] text-[#DC2626] dark:text-[#FCA5A5] mt-1">{sch.last_error}</p>
                      )}
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold shrink-0 ${
                        sch.is_enabled
                          ? 'bg-[#16A34A]/14 text-[#16A34A] dark:text-[#22C55E]'
                          : 'bg-[var(--fc-elevated)] text-[var(--fc-text-muted)]'
                      }`}
                    >
                      {sch.is_enabled ? 'Active' : 'Disabled'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs text-[var(--fc-text-muted)] pt-2 border-t border-[var(--fc-border)]">
                    <div>
                      <span className="text-[10px] text-[var(--fc-text-subtle)] block">Cron Expression</span>
                      <span className="font-mono-tabular text-[var(--fc-text)]">{sch.cron_expression}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[var(--fc-text-subtle)] block">Timezone</span>
                      <span className="text-[var(--fc-text)] truncate block">{sch.timezone}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[var(--fc-text-subtle)] block">Next Fire Time</span>
                      <span className="font-mono-tabular text-[11px] text-[var(--fc-text)]">
                        {sch.next_run_at ? new Date(sch.next_run_at).toLocaleString() : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[var(--fc-text-subtle)] block">Last Run</span>
                      <span className="font-mono-tabular text-[11px] text-[var(--fc-text)]">
                        {sch.last_run_at ? new Date(sch.last_run_at).toLocaleString() : '—'}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--fc-border)]">
                    <button
                      type="button"
                      onClick={() => toggleMut.mutate({ id: sch.id, is_enabled: !sch.is_enabled })}
                      className="flex-1 py-2 px-3 min-h-[38px] rounded-lg border border-[var(--fc-border-strong)] text-xs font-medium text-[var(--fc-text)] hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)] transition-colors text-center"
                    >
                      {sch.is_enabled ? 'Disable' : 'Enable'}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMut.mutate(sch.id)}
                      className="p-2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#DC2626] dark:text-[#EF4444] border border-[#DC2626]/20 hover:bg-[#DC2626]/10"
                      aria-label="Delete schedule"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table View (sm+) */}
            <div className="hidden sm:block surface-card rounded-2xl overflow-hidden overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[820px]">
                <thead className="border-b border-[var(--fc-border)] bg-[var(--fc-sidebar)] text-[var(--fc-text-muted)]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Workflow</th>
                    <th className="py-3 px-4 font-medium">Cron</th>
                    <th className="py-3 px-4 font-medium">Timezone</th>
                    <th className="py-3 px-4 font-medium">Last Run</th>
                    <th className="py-3 px-4 font-medium">Next Run</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--fc-border)]">
                  {(listQuery.data ?? []).map((sch) => (
                    <tr key={sch.id}>
                      <td className="py-3 px-4 font-medium text-[var(--fc-text)]">
                        <div>{sch.workflow_name}</div>
                        {sch.last_error && (
                          <div className="text-[11px] font-normal text-[#DC2626] dark:text-[#FCA5A5] mt-0.5 max-w-xs truncate" title={sch.last_error}>
                            {sch.last_error}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[var(--fc-text-muted)]">{sch.cron_expression}</td>
                      <td className="py-3 px-4 text-[var(--fc-text-muted)]">{sch.timezone}</td>
                      <td className="py-3 px-4 font-mono-tabular text-[var(--fc-text-muted)]">
                        {sch.last_run_at ? new Date(sch.last_run_at).toLocaleString() : '—'}
                        {sch.last_status && (
                          <span className={`ml-1.5 capitalize ${sch.last_status === 'failed' ? 'text-[#DC2626] dark:text-[#F87171]' : ''}`}>
                            ({sch.last_status})
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-[var(--fc-text-muted)]">
                        {sch.next_run_at ? new Date(sch.next_run_at).toLocaleString() : '—'}
                      </td>
                      <td className="py-3 px-4">{sch.is_enabled ? 'Enabled' : 'Disabled'}</td>
                      <td className="py-3 px-4 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => toggleMut.mutate({ id: sch.id, is_enabled: !sch.is_enabled })}
                          className="px-2.5 py-1 rounded-md border border-[var(--fc-border-strong)] hover:bg-[var(--fc-elevated)]"
                        >
                          {sch.is_enabled ? 'Disable' : 'Enable'}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteMut.mutate(sch.id)}
                          className="p-1.5 rounded-md text-[#DC2626] dark:text-[#EF4444] hover:bg-[#DC2626]/10"
                          aria-label="Delete schedule"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Create Cron Schedule">
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            createMut.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-xs font-medium mb-1.5">Workflow</label>
            <select required value={workflowId} onChange={(e) => setWorkflowId(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm">
              <option value="">Select workflow...</option>
              {(wfQuery.data ?? []).map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Cron Expression</label>
            <input required value={cron} onChange={(e) => setCron(e.target.value)} placeholder="*/1 * * * *" className="w-full px-3 py-2 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm font-mono-tabular" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Timezone</label>
            <select value={timezone} onChange={(e) => setTimezone(e.target.value)} className="w-full px-3 py-2 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm">
              <option value="Asia/Kolkata">Asia/Kolkata</option>
              <option value="UTC">UTC</option>
              <option value="America/New_York">America/New_York</option>
              <option value="Europe/London">Europe/London</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Missed Run Policy</label>
            <select value={missedRunPolicy} onChange={(e) => setMissedRunPolicy(e.target.value as 'skip' | 'run_once')} className="w-full px-3 py-2 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm">
              <option value="skip">Skip missed runs (default)</option>
              <option value="run_once">Run once when recovered</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Description</label>
            <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Every minute local test" className="w-full px-3 py-2 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 rounded-lg border border-[var(--fc-border-strong)] text-xs">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#8B5CF6] text-white text-xs font-medium">Create Schedule</button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
