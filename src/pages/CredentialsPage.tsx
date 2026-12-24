import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Modal } from '../components/Modal';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { credentialApi, extractApiError } from '../services/api';
import { useAppStore } from '../stores/appStore';

const CRED_TYPES = [
  { value: 'gemini_api_key', label: 'Gemini API Key', fields: ['api_key'] },
  { value: 'gmail_oauth2', label: 'Gmail OAuth2', fields: ['client_id', 'client_secret', 'refresh_token'] },
  { value: 'http_bearer', label: 'HTTP Bearer Token', fields: ['token'] },
  { value: 'http_basic', label: 'HTTP Basic Auth', fields: ['username', 'password'] },
  { value: 'api_key', label: 'Generic API Key', fields: ['header_name', 'api_key'] },
];

export function CredentialsPage() {
  const health = useAppStore((s) => s.backendHealth);
  const accessToken = useAppStore((s) => s.accessToken);
  const pushToast = useAppStore((s) => s.pushToast);
  const isConnected = (health.status === 'ok' || health.status === 'degraded') && Boolean(accessToken);
  const qc = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [credType, setCredType] = useState('gemini_api_key');
  const [secretFields, setSecretFields] = useState<Record<string, string>>({});

  const listQuery = useQuery({
    queryKey: ['credentials'],
    queryFn: () => credentialApi.list(),
    enabled: isConnected,
  });

  const createMut = useMutation({
    mutationFn: () =>
      credentialApi.create({
        name,
        credential_type: credType,
        secret_payload: secretFields,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['credentials'] });
      setCreateOpen(false);
      setName('');
      setSecretFields({});
      pushToast({ title: 'Credential encrypted and saved', variant: 'success' });
    },
    onError: (err) => pushToast({ title: 'Save failed', description: extractApiError(err), variant: 'error' }),
  });

  const testMut = useMutation({
    mutationFn: (id: string) => credentialApi.test(id),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['credentials'] });
      pushToast({ title: `Test status: ${res.status}`, description: res.detail, variant: res.status === 'valid' ? 'success' : 'warning' });
    },
    onError: (err) => pushToast({ title: 'Test failed', description: extractApiError(err), variant: 'error' }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => credentialApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['credentials'] });
      pushToast({ title: 'Credential deleted', variant: 'info' });
    },
  });

  const activeDef = CRED_TYPES.find((c) => c.value === credType) ?? CRED_TYPES[0];

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    createMut.mutate();
  };

  return (
    <DashboardLayout title="Credentials">
      <div className="max-w-[1200px] mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-[var(--fc-text)]">Credentials Vault</h2>
            <p className="text-sm text-[var(--fc-text-muted)] mt-1">
              Secrets are encrypted on the Django backend with Fernet. Only masked identifiers are ever returned to the browser.
            </p>
          </div>
          <button
            type="button"
            disabled={!isConnected}
            onClick={() => setCreateOpen(true)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] active:bg-[#6D28D9] text-white text-xs font-semibold min-h-[42px] sm:min-h-0 disabled:opacity-45 shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Credential</span>
          </button>
        </div>

        <div className="surface-card rounded-2xl p-4 sm:p-5 flex items-start gap-3 text-xs text-[var(--fc-text-muted)]">
          <ShieldCheck className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Credential secrets are never stored in browser storage, exported workflow JSON, or execution logs. Set <span className="font-mono-tabular text-[var(--fc-text)]">FIELD_ENCRYPTION_KEY</span> inside <span className="font-mono-tabular text-[var(--fc-text)]">backend/.env</span> before storing credentials.
          </p>
        </div>

        {!isConnected ? (
          <div className="surface-card rounded-2xl p-12 text-center">
            <KeyRound className="w-8 h-8 text-[var(--fc-text-subtle)] mx-auto mb-3" />
            <h3 className="text-base font-semibold text-[var(--fc-text)]">Sign in with Django backend running</h3>
            <p className="text-sm text-[var(--fc-text-muted)] mt-1">
              For security, FlowCraft AI never accepts or stores credentials locally in preview mode.
            </p>
          </div>
        ) : (listQuery.data ?? []).length === 0 ? (
          <div className="surface-card rounded-2xl p-12 text-center">
            <KeyRound className="w-8 h-8 text-[var(--fc-text-subtle)] mx-auto mb-3" />
            <p className="text-sm text-[var(--fc-text-muted)]">No encrypted credentials stored yet.</p>
          </div>
        ) : (
          <>
            {/* Mobile Card List (< sm) */}
            <div className="space-y-3 sm:hidden">
              {(listQuery.data ?? []).map((cred) => (
                <div key={cred.id} className="surface-card rounded-2xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-[var(--fc-text)]">{cred.name}</p>
                      <p className="font-mono-tabular text-xs text-[var(--fc-text-muted)] mt-0.5">
                        {cred.masked_identifier}
                      </p>
                    </div>
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#8B5CF6]/12 text-[#7C3AED] dark:text-[#C4B5FD] capitalize">
                      {cred.status}
                    </span>
                  </div>

                  <div className="flex items-center justify-between text-xs text-[var(--fc-text-subtle)] pt-2 border-t border-[var(--fc-border)]">
                    <span className="font-mono-tabular text-[11px]">{cred.credential_type}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => testMut.mutate(cred.id)}
                        disabled={testMut.isPending}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[var(--fc-border-strong)] bg-[var(--fc-card)] hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)] text-xs font-medium text-[var(--fc-text)]"
                      >
                        Test
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteMut.mutate(cred.id)}
                        disabled={deleteMut.isPending}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-[var(--fc-border-strong)] text-[#DC2626] dark:text-[#EF4444] hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)]"
                        aria-label="Delete credential"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table (sm+) */}
            <div className="hidden sm:block surface-card rounded-2xl overflow-hidden overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[680px]">
                <thead className="border-b border-[var(--fc-border)] bg-[var(--fc-sidebar)] text-[var(--fc-text-muted)]">
                  <tr>
                    <th className="py-3 px-4 font-medium">Name</th>
                    <th className="py-3 px-4 font-medium">Type</th>
                    <th className="py-3 px-4 font-medium">Identifier</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--fc-border)]">
                  {(listQuery.data ?? []).map((cred) => (
                    <tr key={cred.id}>
                      <td className="py-3 px-4 font-medium text-[var(--fc-text)]">{cred.name}</td>
                      <td className="py-3 px-4 font-mono-tabular text-[var(--fc-text-muted)]">{cred.credential_type}</td>
                      <td className="py-3 px-4 font-mono-tabular text-[var(--fc-text-muted)]">{cred.masked_identifier}</td>
                      <td className="py-3 px-4 capitalize text-[var(--fc-text)]">{cred.status}</td>
                      <td className="py-3 px-4 text-right space-x-2">
                        <button
                          type="button"
                          onClick={() => testMut.mutate(cred.id)}
                          className="px-2.5 py-1 rounded-md border border-[var(--fc-border-strong)] hover:bg-[var(--fc-elevated)]"
                        >
                          Test
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteMut.mutate(cred.id)}
                          className="p-1.5 rounded-md text-[#DC2626] dark:text-[#EF4444] hover:bg-[var(--fc-elevated)] align-middle"
                          aria-label="Delete credential"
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

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Add Encrypted Credential">
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1.5">Name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Production Gemini Key"
              className="w-full px-3 py-2 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1.5">Type</label>
            <select
              value={credType}
              onChange={(e) => {
                setCredType(e.target.value);
                setSecretFields({});
              }}
              className="w-full px-3 py-2 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm"
            >
              {CRED_TYPES.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </div>
          {activeDef.fields.map((field) => (
            <div key={field}>
              <label className="block text-xs font-medium mb-1.5 capitalize">{field.replace(/_/g, ' ')}</label>
              <input
                type={field.includes('key') || field.includes('token') || field.includes('secret') || field.includes('password') ? 'password' : 'text'}
                required
                value={secretFields[field] ?? ''}
                onChange={(e) => setSecretFields((prev) => ({ ...prev, [field]: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-sm font-mono-tabular"
              />
            </div>
          ))}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 rounded-lg border border-[var(--fc-border-strong)] text-xs">
              Cancel
            </button>
            <button type="submit" disabled={createMut.isPending} className="px-4 py-2 rounded-lg bg-[#8B5CF6] text-white text-xs font-medium">
              Encrypt & Save
            </button>
          </div>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
