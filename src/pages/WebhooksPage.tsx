import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Plus, Trash2, Webhook } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Modal } from '../components/Modal';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { extractApiError, webhookApi, workflowApi } from '../services/api';
import { useAppStore } from '../stores/appStore';

export function WebhooksPage() {
  const health = useAppStore((s) => s.backendHealth);
  const accessToken = useAppStore((s) => s.accessToken);
  const apiOrigin = useAppStore((s) => s.apiOrigin);
  const pushToast = useAppStore((s) => s.pushToast);
  const isConnected = (health.status === 'ok' || health.status === 'degraded') && Boolean(accessToken);
  const qc = useQueryClient();

  const [open, setOpen] = useState(false);
  const [workflowId, setWorkflowId] = useState('');
  const [mode, setMode] = useState<'test' | 'production'>('test');
  const [secret, setSecret] = useState('');
  const [rotatedSecret, setRotatedSecret] = useState<string | null>(null);

  const hooksQuery = useQuery({
    queryKey: ['webhooks'],
    queryFn: () => webhookApi.list(),
    enabled: isConnected,
  });

  const wfQuery = useQuery({
    queryKey: ['workflows'],
    queryFn: () => workflowApi.list(),
    enabled: isConnected,
  });

  const createMut = useMutation({
    mutationFn: () => webhookApi.create({ workflow_id: workflowId, mode, secret: secret || undefined }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['webhooks'] });
      setOpen(false);
      setSecret('');
      pushToast({ title: 'Webhook endpoint created', variant: 'success' });
    },
    onError: (err) => pushToast({ title: 'Create failed', description: extractApiError(err), variant: 'error' }),
  });

  const rotateMut = useMutation({
    mutationFn: (id: string) => webhookApi.rotateSecret(id),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['webhooks'] });
      setRotatedSecret(res.secret);
      pushToast({ title: 'Webhook secret rotated', description: 'Copy it now; it will not be shown again.', variant: 'success' });
    },
    onError: (err) => pushToast({ title: 'Rotate failed', description: extractApiError(err), variant: 'error' }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => webhookApi.remove(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['webhooks'] }),
  });

  const copyText = (value: string, label: string) => {
    void navigator.clipboard.writeText(value);
    pushToast({ title: `Copied ${label}`, variant: 'info' });
  };

  const sampleUrl = `${apiOrigin}/api/v1/webhooks/wh_example_id/`;
  const psSnippet = `$url = "${sampleUrl}"
$secret = "YOUR_WEBHOOK_SECRET"
$body = '{"name":"Ada","email":"ada@example.local"}'
$ts = [int][double]::Parse((Get-Date -UFormat %s))
$hmac = New-Object System.Security.Cryptography.HMACSHA256
$hmac.Key = [Text.Encoding]::UTF8.GetBytes($secret)
$sig = ($hmac.ComputeHash([Text.Encoding]::UTF8.GetBytes("$ts.$body")) | ForEach-Object { $_.ToString("x2") }) -join ""
# Valid signed request (returns 200)
Invoke-RestMethod -Method Post -Uri $url -ContentType "application/json" -Headers @{ "X-FlowCraft-Signature" = "sha256=$sig"; "X-FlowCraft-Timestamp" = "$ts"; "Idempotency-Key" = "test-001" } -Body $body`;

  return (
    <DashboardLayout title="Webhooks">
      <div className="max-w-[1200px] mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-[var(--fc-text)]">Inbound Webhooks</h2>
            <p className="text-sm text-[var(--fc-text-muted)] mt-1">
              Trigger workflows from local HTTP POST requests with optional HMAC signature verification and duplicate-event protection.
            </p>
          </div>
          <button
            type="button"
            disabled={!isConnected}
            onClick={() => setOpen(true)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] active:bg-[#6D28D9] text-white text-xs font-semibold min-h-[42px] sm:min-h-0 disabled:opacity-45 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Webhook</span>
          </button>
        </div>

        {/* Local PowerShell snippet */}
        <div className="surface-card rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-[var(--fc-text)]">Local Windows PowerShell Test Request</p>
            <button
              type="button"
              onClick={() => copyText(psSnippet, 'PowerShell command')}
              className="inline-flex items-center gap-1 text-xs text-[var(--fc-text-muted)] hover:text-[var(--fc-text)] px-2 py-1 rounded-md"
            >
              <Copy className="w-3 h-3" /> Copy
            </button>
          </div>
          <pre className="p-3 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border)] font-mono-tabular text-[11px] overflow-x-auto text-[var(--fc-text-muted)]">
            {psSnippet}
          </pre>
        </div>

        {!isConnected ? (
          <div className="surface-card rounded-2xl p-12 text-center">
            <Webhook className="w-8 h-8 text-[var(--fc-text-subtle)] mx-auto mb-3" />
            <p className="text-sm text-[var(--fc-text-muted)]">
              Connect the Django backend and sign in to create and inspect live webhook endpoints.
            </p>
          </div>
        ) : (hooksQuery.data ?? []).length === 0 ? (
          <div className="surface-card rounded-2xl p-12 text-center">
            <Webhook className="w-8 h-8 text-[var(--fc-text-subtle)] mx-auto mb-3" />
            <p className="text-sm text-[var(--fc-text-muted)]">No webhook endpoints registered yet.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {(hooksQuery.data ?? []).map((wh) => (
              <div key={wh.id} className="surface-card rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-[var(--fc-text)]">
                    {wh.workflow_name} · <span className="capitalize font-normal text-[var(--fc-text-muted)]">{wh.mode}</span>
                  </p>
                  <p className="font-mono-tabular text-xs text-[var(--fc-text-muted)] truncate mt-1">
                    {wh.endpoint_url}
                  </p>
                  <p className="text-[11px] text-[var(--fc-text-subtle)] mt-1">
                    {wh.total_events} events · {wh.has_secret ? 'HMAC secret enabled' : 'No secret'}
                  </p>
                </div>
                <div className="flex items-center gap-2 pt-2 sm:pt-0 border-t sm:border-0 border-[var(--fc-border)] w-full sm:w-auto justify-end shrink-0">
                  <button
                    type="button"
                    onClick={() => copyText(wh.endpoint_url, 'webhook URL')}
                    className="min-h-[38px] px-3 py-2 rounded-lg border border-[var(--fc-border-strong)] bg-[var(--fc-card)] hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)] text-xs font-medium text-[var(--fc-text)]"
                  >
                    Copy URL
                  </button>
                  <button
                    type="button"
                    onClick={() => rotateMut.mutate(wh.id)}
                    className="min-h-[38px] px-3 py-2 rounded-lg border border-[var(--fc-border-strong)] bg-[var(--fc-card)] hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)] text-xs font-medium text-[var(--fc-text)]"
                  >
                    Rotate Secret
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteMut.mutate(wh.id)}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-[var(--fc-border-strong)] text-[#DC2626] dark:text-[#EF4444] hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)]"
                    aria-label="Delete webhook"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Create Webhook Endpoint">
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
            <label className="block text-xs font-medium mb-1.5">Mode</label>
            <select value={mode} onChange={(e) => setMode(e.target.value as 'test' | 'production')} className="w-full px-3 py-2 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm">
              <option value="test">Test</option>
              <option value="production">Production (Active workflows only)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Optional HMAC Secret</label>
            <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="Leave blank to disable signature check" className="w-full px-3 py-2 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm font-mono-tabular" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setOpen(false)} className="px-4 py-2 rounded-lg border border-[var(--fc-border-strong)] text-xs">Cancel</button>
            <button type="submit" className="px-4 py-2 rounded-lg bg-[#8B5CF6] text-white text-xs font-medium">Create</button>
          </div>
        </form>
      </Modal>
      <Modal open={Boolean(rotatedSecret)} onClose={() => setRotatedSecret(null)} title="New Webhook Secret">
        <div className="space-y-4">
          <p className="text-xs text-[var(--fc-text-muted)]">
            Copy and save this HMAC-SHA256 signing secret now. It will not be displayed again. The previous secret remains valid for a 1-hour rotation grace period.
          </p>
          <pre className="p-3 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border)] font-mono-tabular text-xs break-all">
            {rotatedSecret}
          </pre>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => rotatedSecret && copyText(rotatedSecret, 'webhook secret')}
              className="px-4 py-2 rounded-lg bg-[#8B5CF6] text-white text-xs font-medium"
            >
              Copy Secret
            </button>
            <button type="button" onClick={() => setRotatedSecret(null)} className="px-4 py-2 rounded-lg border border-[var(--fc-border-strong)] text-xs">
              Done
            </button>
          </div>
        </div>
      </Modal>
    </DashboardLayout>
  );
}
