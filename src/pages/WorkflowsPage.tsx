import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Copy,
  Download,
  MoreHorizontal,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
  Workflow,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { extractApiError, workflowApi } from '../services/api';
import { useAppStore } from '../stores/appStore';
import type { WorkflowRecord, WorkflowStatus } from '../types';

export function WorkflowsPage() {
  const health = useAppStore((s) => s.backendHealth);
  const accessToken = useAppStore((s) => s.accessToken);
  const localDrafts = useAppStore((s) => s.localDrafts);
  const saveLocalDraft = useAppStore((s) => s.saveLocalDraft);
  const deleteLocalDraft = useAppStore((s) => s.deleteLocalDraft);
  const pushToast = useAppStore((s) => s.pushToast);

  const isConnected = (health.status === 'ok' || health.status === 'degraded') && Boolean(accessToken);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | WorkflowStatus>('all');
  const [sortBy, setSortBy] = useState<'updated' | 'created' | 'name'>('updated');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const workflowsQuery = useQuery({
    queryKey: ['workflows'],
    queryFn: () => workflowApi.list(),
    enabled: isConnected,
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ['workflows'] });

  const toggleStatus = useMutation({
    mutationFn: (wf: WorkflowRecord) =>
      workflowApi.update(wf.id, { status: wf.status === 'active' ? 'inactive' : 'active' }),
    onSuccess: () => {
      refresh();
      pushToast({ title: 'Workflow status updated', variant: 'success' });
    },
    onError: (err) => pushToast({ title: 'Update failed', description: extractApiError(err), variant: 'error' }),
  });

  const archiveWf = useMutation({
    mutationFn: (wf: WorkflowRecord) => workflowApi.update(wf.id, { status: 'archived' }),
    onSuccess: () => {
      refresh();
      pushToast({ title: 'Workflow archived', variant: 'info' });
    },
  });

  const duplicateWf = useMutation({
    mutationFn: (id: string) => workflowApi.duplicate(id),
    onSuccess: () => {
      refresh();
      pushToast({ title: 'Workflow duplicated', variant: 'success' });
    },
  });

  const deleteWf = useMutation({
    mutationFn: (id: string) => workflowApi.remove(id),
    onSuccess: () => {
      refresh();
      pushToast({ title: 'Workflow deleted', variant: 'info' });
    },
  });

  const allWorkflows = isConnected ? workflowsQuery.data ?? [] : localDrafts;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...allWorkflows]
      .filter((wf) => (statusFilter === 'all' ? true : wf.status === statusFilter))
      .filter(
        (wf) =>
          !q ||
          wf.name.toLowerCase().includes(q) ||
          wf.description.toLowerCase().includes(q) ||
          wf.tags.some((t) => t.toLowerCase().includes(q))
      )
      .sort((a, b) => {
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        if (sortBy === 'created') return b.created_at.localeCompare(a.created_at);
        return b.updated_at.localeCompare(a.updated_at);
      });
  }, [allWorkflows, search, statusFilter, sortBy]);

  const handleExport = (wf: WorkflowRecord) => {
    const payload = {
      name: wf.name,
      description: wf.description,
      tags: wf.tags,
      nodes: wf.nodes,
      edges: wf.edges,
      exported_at: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${wf.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'workflow'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setOpenMenuId(null);
    pushToast({ title: 'Exported JSON without credentials', variant: 'success' });
  };

  const handleImport = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (isConnected) {
        const created = await workflowApi.importJson(parsed);
        refresh();
        pushToast({ title: 'Imported workflow', description: created.name, variant: 'success' });
        navigate(`/app/workflows/${created.id}`);
      } else {
        const id = `local-${Date.now()}`;
        const now = new Date().toISOString();
        saveLocalDraft({
          id,
          name: String(parsed.name ?? 'Imported Workflow'),
          description: String(parsed.description ?? ''),
          status: 'inactive',
          tags: Array.isArray(parsed.tags) ? parsed.tags.map(String) : ['imported'],
          version: 1,
          nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
          edges: Array.isArray(parsed.edges) ? parsed.edges : [],
          node_count: Array.isArray(parsed.nodes) ? parsed.nodes.length : 0,
          last_execution_at: null,
          last_execution_status: null,
          created_at: now,
          updated_at: now,
          is_local_draft: true,
        });
        pushToast({ title: 'Imported as local preview draft', variant: 'success' });
        navigate(`/app/workflows/${id}`);
      }
    } catch (err) {
      pushToast({ title: 'Import failed', description: extractApiError(err), variant: 'error' });
    }
  };

  return (
    <DashboardLayout title="Workflows">
      <div className="max-w-[1360px] mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold text-[var(--fc-text)]">
              {isConnected ? 'Workflows' : 'Local Preview Drafts'}
            </h2>
            <p className="text-sm text-[var(--fc-text-muted)] mt-1">
              {isConnected
                ? 'Stored persistently inside your isolated workspace.'
                : 'Stored in browser localStorage for UI inspection until the Django backend is connected.'}
            </p>
          </div>
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleImport(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl border border-[var(--fc-border-strong)] bg-[var(--fc-card)] hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)] text-xs font-medium text-[var(--fc-text)] whitespace-nowrap min-h-[42px] sm:min-h-0"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import JSON</span>
            </button>
            <Link
              to="/app/workflows/new"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] active:bg-[#6D28D9] text-white text-xs font-medium whitespace-nowrap min-h-[42px] sm:min-h-0 shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Workflow</span>
            </Link>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 w-full max-w-md">
            <Search className="w-4 h-4 text-[var(--fc-text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, description, or tag..."
              className="w-full pl-9 pr-3 py-2.5 sm:py-2 rounded-xl bg-[var(--fc-card)] border border-[var(--fc-border)] text-sm text-[var(--fc-text)] focus:outline-none focus:border-[#8B5CF6] min-h-[42px] sm:min-h-0"
            />
          </div>
          <div className="flex items-center justify-between sm:justify-start gap-2 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
            <div className="flex items-center p-1 rounded-xl bg-[var(--fc-card)] border border-[var(--fc-border)] shrink-0">
              {(['all', 'active', 'inactive', 'archived'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`px-3 py-1.5 sm:py-1 rounded-lg text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 min-h-[36px] sm:min-h-0 flex items-center justify-center ${
                    statusFilter === status
                      ? 'bg-[#8B5CF6]/16 text-[#7C3AED] dark:text-[#C4B5FD]'
                      : 'text-[var(--fc-text-muted)] hover:text-[var(--fc-text)]'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'updated' | 'created' | 'name')}
              className="px-3 py-2 sm:py-1.5 rounded-xl bg-[var(--fc-card)] border border-[var(--fc-border)] text-xs text-[var(--fc-text)] shrink-0 min-h-[40px] sm:min-h-0 focus:outline-none focus:border-[#8B5CF6]"
            >
              <option value="updated">Last modified</option>
              <option value="created">Date created</option>
              <option value="name">Name (A–Z)</option>
            </select>
          </div>
        </div>

        {/* Grid */}
        {filtered.length === 0 ? (
          <div className="surface-card rounded-2xl p-12 text-center">
            <Workflow className="w-8 h-8 text-[var(--fc-text-subtle)] mx-auto mb-3" />
            <h3 className="text-base font-semibold text-[var(--fc-text)]">No workflows found</h3>
            <p className="text-sm text-[var(--fc-text-muted)] mt-1 max-w-md mx-auto">
              Create a blank automation canvas, import a JSON workflow export, or copy one of the 12 built-in templates.
            </p>
            <div className="mt-5 flex items-center justify-center gap-3">
              <Link
                to="/app/workflows/new"
                className="px-4 py-2 rounded-lg bg-[#8B5CF6] text-white text-xs font-medium"
              >
                Create Workflow
              </Link>
              <Link
                to="/app/templates"
                className="px-4 py-2 rounded-lg border border-[var(--fc-border-strong)] text-xs font-medium text-[var(--fc-text)]"
              >
                Explore Templates
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((wf) => (
              <div
                key={wf.id}
                className="surface-card rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-[#8B5CF6]/40 transition-colors relative"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <Link
                      to={`/app/workflows/${wf.id}`}
                      className="text-base font-semibold text-[var(--fc-text)] hover:text-[#7C3AED] dark:hover:text-[#A78BFA] transition-colors leading-snug"
                    >
                      {wf.name}
                    </Link>
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setOpenMenuId(openMenuId === wf.id ? null : wf.id)}
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-[var(--fc-text-muted)] hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)] -mr-2"
                        aria-label="Workflow actions"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                      {openMenuId === wf.id && (
                        <div className="absolute right-0 mt-1 w-48 surface-card rounded-xl shadow-2xl p-1.5 z-20 text-xs border border-[var(--fc-border)]">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              if (isConnected) {
                                duplicateWf.mutate(wf.id);
                              } else {
                                saveLocalDraft({
                                  ...wf,
                                  id: `local-${Date.now()}`,
                                  name: `${wf.name} (Copy)`,
                                  created_at: new Date().toISOString(),
                                });
                                pushToast({ title: 'Duplicated local draft', variant: 'success' });
                              }
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)] text-left min-h-[38px]"
                          >
                            <Copy className="w-3.5 h-3.5 shrink-0" /> Duplicate
                          </button>
                          <button
                            type="button"
                            onClick={() => handleExport(wf)}
                            className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)] text-left min-h-[38px]"
                          >
                            <Download className="w-3.5 h-3.5 shrink-0" /> Export JSON
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              if (isConnected) {
                                archiveWf.mutate(wf);
                              } else {
                                saveLocalDraft({ ...wf, status: 'archived' });
                              }
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)] text-left min-h-[38px]"
                          >
                            <Archive className="w-3.5 h-3.5 shrink-0" /> Archive
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              if (isConnected) {
                                deleteWf.mutate(wf.id);
                              } else {
                                deleteLocalDraft(wf.id);
                                pushToast({ title: 'Local draft deleted', variant: 'info' });
                              }
                            }}
                            className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)] text-left min-h-[38px] text-[#DC2626] dark:text-[#EF4444]"
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" /> Delete
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-[var(--fc-text-muted)] mt-2 line-clamp-2 leading-relaxed">
                    {wf.description || 'No description provided.'}
                  </p>
                </div>

                <div className="space-y-3 pt-3 border-t border-[var(--fc-border)]">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--fc-text-muted)]">
                    <span className="font-mono-tabular">{wf.nodes.length} nodes</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{wf.is_local_draft ? 'Local draft' : wf.status}</span>
                    {wf.last_execution_status && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Last: {wf.last_execution_status}</span>
                      </>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      to={`/app/workflows/${wf.id}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg min-h-[36px] text-xs font-semibold text-[#7C3AED] dark:text-[#A78BFA] hover:bg-[#8B5CF6]/10 active:bg-[#8B5CF6]/20 transition-colors"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>Open Editor</span>
                    </Link>
                    {isConnected && (
                      <button
                        type="button"
                        onClick={() => toggleStatus.mutate(wf)}
                        className="px-2.5 py-1.5 rounded-lg min-h-[36px] text-xs font-medium text-[var(--fc-text-muted)] hover:text-[var(--fc-text)] hover:bg-[var(--fc-elevated)] transition-colors"
                      >
                        {wf.status === 'active' ? 'Deactivate' : 'Activate'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
