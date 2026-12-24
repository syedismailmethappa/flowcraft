import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PlaySquare, ServerOff, Square } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Modal } from '../components/Modal';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { executionApi, extractApiError } from '../services/api';
import { useAppStore } from '../stores/appStore';
import type { ExecutionStatus } from '../types';

export function ExecutionsPage() {
  const [params, setParams] = useSearchParams();
  const [statusFilter, setStatusFilter] = useState<'all' | ExecutionStatus>('all');
  const health = useAppStore((s) => s.backendHealth);
  const accessToken = useAppStore((s) => s.accessToken);
  const pushToast = useAppStore((s) => s.pushToast);
  const isConnected = (health.status === 'ok' || health.status === 'degraded') && Boolean(accessToken);
  const qc = useQueryClient();

  const listQuery = useQuery({
    queryKey: ['executions', statusFilter],
    queryFn: () => executionApi.list(statusFilter === 'all' ? undefined : { status: statusFilter }),
    enabled: isConnected,
    refetchInterval: (query) => {
      if (!isConnected || query.state.error) return false;
      const items = query.state.data ?? [];
      const hasActive = items.some((ex) => ex.status === 'pending' || ex.status === 'running');
      return hasActive ? 2000 : 10000;
    },
  });

  const selectedId = params.get('id');
  const detailQuery = useQuery({
    queryKey: ['execution-detail', selectedId],
    queryFn: () => executionApi.get(selectedId!),
    enabled: isConnected && Boolean(selectedId),
    refetchInterval: (query) => {
      if (!isConnected || !selectedId || query.state.error) return false;
      const st = query.state.data?.status;
      return st === 'pending' || st === 'running' ? 1500 : false;
    },
  });

  const cancelMut = useMutation({
    mutationFn: (id: string) => executionApi.cancel(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['executions'] });
      qc.invalidateQueries({ queryKey: ['execution-detail', selectedId] });
      pushToast({ title: 'Cancellation requested', variant: 'info' });
    },
    onError: (err) => pushToast({ title: 'Cancel failed', description: extractApiError(err), variant: 'error' }),
  });

  const rows = listQuery.data ?? [];

  return (
    <DashboardLayout title="Executions">
      <div className="max-w-[1360px] mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-[var(--fc-text)]">Execution History</h2>
            <p className="text-sm text-[var(--fc-text-muted)] mt-1">
              Inspect node-level timelines, redacted inputs/outputs, retries, and errors from Django runs.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[var(--fc-card)] border border-[var(--fc-border)]">
            {(['all', 'completed', 'failed', 'running', 'pending', 'cancelled'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 rounded-md text-xs font-medium capitalize whitespace-nowrap shrink-0 ${
                  statusFilter === st
                    ? 'bg-[#8B5CF6]/16 text-[#7C3AED] dark:text-[#C4B5FD]'
                    : 'text-[var(--fc-text-muted)] hover:text-[var(--fc-text)]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        {!isConnected ? (
          <div className="surface-card rounded-2xl p-12 text-center">
            <ServerOff className="w-8 h-8 text-[var(--fc-text-subtle)] mx-auto mb-3" />
            <h3 className="text-base font-semibold text-[var(--fc-text)]">Backend connection required</h3>
            <p className="text-sm text-[var(--fc-text-muted)] mt-1 max-w-md mx-auto">
              FlowCraft AI never fakes execution logs. Start your local Django backend and sign in to execute workflows and inspect real node outputs.
            </p>
          </div>
        ) : rows.length === 0 ? (
          <div className="surface-card rounded-2xl p-12 text-center">
            <PlaySquare className="w-8 h-8 text-[var(--fc-text-subtle)] mx-auto mb-3" />
            <h3 className="text-base font-semibold text-[var(--fc-text)]">No matching executions</h3>
            <p className="text-sm text-[var(--fc-text-muted)] mt-1">
              Trigger a workflow manually, via webhook, or via schedule to populate this history table.
            </p>
          </div>
        ) : (
          <div className="surface-card rounded-2xl overflow-hidden overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[780px]">
              <thead className="border-b border-[var(--fc-border)] bg-[var(--fc-sidebar)] text-[var(--fc-text-muted)]">
                <tr>
                  <th className="py-3 px-4 font-medium">Execution ID</th>
                  <th className="py-3 px-4 font-medium">Workflow</th>
                  <th className="py-3 px-4 font-medium">Trigger</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Nodes</th>
                  <th className="py-3 px-4 font-medium text-right">Duration</th>
                  <th className="py-3 px-4 font-medium">Started</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--fc-border)]">
                {rows.map((ex) => (
                  <tr
                    key={ex.id}
                    onClick={() => setParams({ id: ex.id })}
                    className="hover:bg-[var(--fc-elevated)]/45 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-mono-tabular text-[var(--fc-text-muted)]">
                      {ex.id.slice(0, 8)}
                    </td>
                    <td className="py-3 px-4 font-medium text-[var(--fc-text)]">{ex.workflow_name}</td>
                    <td className="py-3 px-4 text-[var(--fc-text-muted)]">{ex.trigger_type}</td>
                    <td className="py-3 px-4 capitalize text-[var(--fc-text)]">{ex.status}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular">{ex.executed_node_count}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular">{ex.duration_ms ?? '—'} ms</td>
                    <td className="py-3 px-4 font-mono-tabular text-[var(--fc-text-muted)]">
                      {ex.started_at ? new Date(ex.started_at).toLocaleString() : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        open={Boolean(selectedId && detailQuery.data)}
        onClose={() => setParams({})}
        title={detailQuery.data ? `Execution ${detailQuery.data.id.slice(0, 8)}` : 'Execution Details'}
        description={detailQuery.data ? `${detailQuery.data.workflow_name} · v${detailQuery.data.workflow_version} · ${detailQuery.data.status}` : undefined}
        maxWidthClass="max-w-3xl"
      >
        {detailQuery.data && (
          <div className="space-y-5">
            {(detailQuery.data.status === 'running' || detailQuery.data.status === 'pending') && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => cancelMut.mutate(detailQuery.data!.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#EF4444]/40 text-[#DC2626] dark:text-[#EF4444] text-xs font-medium"
                >
                  <Square className="w-3 h-3" /> Cancel Execution
                </button>
              </div>
            )}
            {detailQuery.data.error_summary && (
              <div className="p-3 rounded-xl bg-[#EF4444]/10 border border-[#EF4444]/30 text-xs text-[#DC2626] dark:text-[#FCA5A5]">
                {detailQuery.data.error_summary}
              </div>
            )}
            <div className="space-y-3">
              {(detailQuery.data.node_executions ?? []).map((ne) => (
                <div key={ne.id} className="p-4 rounded-xl bg-[var(--fc-bg)] border border-[var(--fc-border)] space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--fc-text)]">{ne.node_name}</span>
                    <span className="font-mono-tabular text-[var(--fc-text-muted)]">
                      {ne.status} · {ne.duration_ms ?? 0} ms · retries: {ne.retry_count}
                    </span>
                  </div>
                  {ne.error_message && (
                    <p className="text-xs text-[#DC2626] dark:text-[#EF4444]">{ne.error_message}</p>
                  )}
                  <details className="text-xs">
                    <summary className="cursor-pointer text-[var(--fc-text-muted)] hover:text-[var(--fc-text)]">
                      Inspect Input / Output JSON (secrets redacted)
                    </summary>
                    <pre className="mt-2 p-3 rounded-lg bg-[var(--fc-card)] border border-[var(--fc-border)] font-mono-tabular text-[11px] overflow-x-auto">
                      {JSON.stringify({ input: ne.input_data, output: ne.output_data }, null, 2)}
                    </pre>
                  </details>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </DashboardLayout>
  );
}
