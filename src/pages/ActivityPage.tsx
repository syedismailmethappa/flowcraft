import { useQuery } from '@tanstack/react-query';
import { Activity } from 'lucide-react';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { workspaceApi } from '../services/api';
import { useAppStore } from '../stores/appStore';

export function ActivityPage() {
  const health = useAppStore((s) => s.backendHealth);
  const accessToken = useAppStore((s) => s.accessToken);
  const isConnected = (health.status === 'ok' || health.status === 'degraded') && Boolean(accessToken);

  const query = useQuery({
    queryKey: ['activity'],
    queryFn: () => workspaceApi.activity(),
    enabled: isConnected,
  });

  return (
    <DashboardLayout title="Activity">
      <div className="max-w-[1100px] mx-auto space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-[var(--fc-text)]">Audit Activity Log</h2>
          <p className="text-sm text-[var(--fc-text-muted)] mt-1">
            Tracks workflow mutations, executions, credential updates, and webhook changes across your workspace.
          </p>
        </div>

        {!isConnected ? (
          <div className="surface-card rounded-2xl p-12 text-center">
            <Activity className="w-8 h-8 text-[var(--fc-text-subtle)] mx-auto mb-3" />
            <p className="text-sm text-[var(--fc-text-muted)]">Connect the Django backend to inspect audit logs.</p>
          </div>
        ) : (query.data ?? []).length === 0 ? (
          <div className="surface-card rounded-2xl p-12 text-center">
            <p className="text-sm text-[var(--fc-text-muted)]">No workspace activity logged yet.</p>
          </div>
        ) : (
          <div className="surface-card rounded-2xl divide-y divide-[var(--fc-border)]">
            {(query.data ?? []).map((log) => (
              <div key={log.id} className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs">
                <div>
                  <span className="font-medium text-[var(--fc-text)]">{log.action}</span>
                  <span className="mx-2 text-[var(--fc-text-subtle)]">·</span>
                  <span className="text-[var(--fc-text-muted)]">
                    {log.target_type}: {log.target_name}
                  </span>
                </div>
                <span className="font-mono-tabular text-[var(--fc-text-subtle)]">
                  {log.actor_email} · {new Date(log.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
