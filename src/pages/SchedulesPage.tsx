import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Modal } from '../components/Modal';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { extractApiError, scheduleApi, workflowApi } from '../services/api';
import { useAppStore } from '../stores/appStore';

export function SchedulesPage() {
  const health = useAppStore((s) => s.backendHealth);
  const accessToken = useAppStore((s) => s.accessToken);
  const pushToast = useAppStore((s) => s.pushToast);
  const isConnected = (health.status === 'ok' || health.status === 'degraded') && Boolean(accessToken);
  const isSyncMode = (health.status === 'ok' || health.status === 'degraded') && health.execution_mode !== 'celery';
  const qc = useQueryClient();

  const [open, setOpen] = useState(false);
  const [workflowId, setWorkflowId] = useState('');
  const [cron, setCron] = useState('*/1 * * * *');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [missedRunPolicy, setMissedRunPolicy] = useState<'skip' | 'run_once'>('skip');
  const [description, setDescription] = useState('');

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
        is_enabled: !isSyncMode,
        missed_run_policy: missedRunPolicy,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['schedules'] });
      setOpen(false);
      pushToast({
        title: 'Schedule created',
        description: isSyncMode ? 'Saved as disabled because the backend is running in sync mode.' : undefined,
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

  return (
    <DashboardLayout title="Schedules">
      <div className="max-w-[1200px] mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-[var(--fc-text)]">Scheduled Workflows</h2>
            <p className="text-sm text-[var(--fc-text-muted)] mt-1">
              Default timezone is Asia/Kolkata. Scheduled runs require Redis, Celery worker, and Celery Beat running locally.
            </p>
          </div>
          <button
            type="button"
            disabled={!isConnected}
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#8B5CF6] text-white text-xs font-medium disabled:opacity-45"
          >
            <Plus className="w-3.5 h-3.5" /> New Schedule
          </button>
        </div>

        <div className="surface-card rounded-2xl p-4 space-y-1.5 text-xs text-[var(--fc-text-muted)]">
          <div className="font-mono-tabular">celery -A config worker -l info · celery -A config beat -l info</div>
          {isSyncMode && (
            <p className="text-[#D97706] dark:text-[#FBBF24]">
              Backend is currently running in <span className="font-mono-tabular">EXECUTION_MODE=sync</span>. New schedules are saved disabled and will not run automatically until Redis, Celery worker, and Celery Beat are enabled.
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
          <div className="surface-card rounded-2xl overflow-hidden overflow-x-auto">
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
                        className="px-2.5 py-1 rounded-md border border-[var(--fc-border-strong)]"
                      >
                        {sch.is_enabled ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteMut.mutate(sch.id)}
                        className="p-1.5 rounded-md text-[#DC2626] dark:text-[#EF4444]"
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
