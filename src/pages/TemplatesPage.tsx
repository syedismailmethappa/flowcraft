import { useQuery } from '@tanstack/react-query';
import { ArrowRight, KeyRound, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Modal } from '../components/Modal';
import { BUILTIN_TEMPLATES } from '../data/templates';
import { DashboardLayout } from '../layouts/DashboardLayout';
import { extractApiError, templateApi } from '../services/api';
import { useAppStore } from '../stores/appStore';
import type { WorkflowTemplateRecord } from '../types';

export function TemplatesPage() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const navigate = useNavigate();

  const health = useAppStore((s) => s.backendHealth);
  const accessToken = useAppStore((s) => s.accessToken);
  const saveLocalDraft = useAppStore((s) => s.saveLocalDraft);
  const pushToast = useAppStore((s) => s.pushToast);
  const isConnected = (health.status === 'ok' || health.status === 'degraded') && Boolean(accessToken);

  const remoteTemplates = useQuery({
    queryKey: ['templates'],
    queryFn: () => templateApi.list(),
    enabled: isConnected,
  });

  const templates = (remoteTemplates.data?.length ? remoteTemplates.data : BUILTIN_TEMPLATES);
  const categories = useMemo(
    () => ['All', ...Array.from(new Set(templates.map((t) => t.category)))],
    [templates]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((t) => {
      const catOk = category === 'All' || t.category === category;
      const qOk =
        !q ||
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q));
      return catOk && qOk;
    });
  }, [templates, category, search]);

  const previewSlug = params.get('preview');
  const previewTemplate = templates.find((t) => t.slug === previewSlug) ?? null;

  const handleUseTemplate = async (tpl: WorkflowTemplateRecord) => {
    if (isConnected) {
      try {
        const created = await templateApi.clone(tpl.slug);
        pushToast({ title: 'Template cloned to workspace', description: created.name, variant: 'success' });
        navigate(`/app/workflows/${created.id}`);
        return;
      } catch (err) {
        pushToast({ title: 'Clone failed', description: extractApiError(err), variant: 'error' });
        return;
      }
    }
    const id = `local-${tpl.slug}-${Date.now()}`;
    const now = new Date().toISOString();
    saveLocalDraft({
      id,
      name: tpl.name,
      description: tpl.description,
      status: 'inactive',
      tags: tpl.tags,
      version: 1,
      nodes: tpl.nodes,
      edges: tpl.edges,
      node_count: tpl.nodes.length,
      last_execution_at: null,
      last_execution_status: null,
      created_at: now,
      updated_at: now,
      is_local_draft: true,
    });
    pushToast({
      title: 'Opened as local preview draft',
      description: 'Connect the Django backend to persist and execute this workflow.',
      variant: 'info',
    });
    navigate(`/app/workflows/${id}`);
  };

  return (
    <DashboardLayout title="Templates">
      <div className="max-w-[1360px] mx-auto space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-[var(--fc-text)]">Template Marketplace</h2>
          <p className="text-sm text-[var(--fc-text-muted)] mt-1">
            12 free built-in workflow blueprints with valid directed acyclic graphs.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 w-full max-w-md">
            <Search className="w-4 h-4 text-[var(--fc-text-subtle)] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search templates..."
              className="w-full pl-9 pr-3 py-2.5 sm:py-2 rounded-xl bg-[var(--fc-card)] border border-[var(--fc-border)] text-sm text-[var(--fc-text)] focus:outline-none focus:border-[#EA4B71] min-h-[42px] sm:min-h-0"
            />
          </div>
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-[var(--fc-card)] border border-[var(--fc-border)] overflow-x-auto max-w-full pb-1 sm:pb-1 scrollbar-none">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 sm:py-1 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors min-h-[36px] sm:min-h-0 flex items-center justify-center ${
                  category === cat
                    ? 'bg-[#EA4B71]/16 text-[#D63B61] dark:text-[#FFB3C7]'
                    : 'text-[var(--fc-text-muted)] hover:text-[var(--fc-text)]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((tpl) => (
            <div
              key={tpl.id}
              className="surface-card rounded-2xl p-6 flex flex-col justify-between gap-5 hover:border-[#EA4B71]/45 transition-colors"
            >
              <div>
                <p className="text-xs text-[var(--fc-text-muted)]">
                  {tpl.category} · {tpl.nodes.length} nodes · {tpl.difficulty}
                </p>
                <h3 className="mt-2 text-base font-semibold text-[var(--fc-text)]">{tpl.name}</h3>
                <p className="mt-2 text-sm text-[var(--fc-text-muted)] leading-relaxed">
                  {tpl.description}
                </p>
              </div>
              <div className="space-y-3 pt-3 border-t border-[var(--fc-border)]">
                <p className="text-[11px] text-[var(--fc-text-subtle)] flex items-center gap-1.5">
                  <KeyRound className="w-3 h-3 shrink-0" />
                  <span>
                    {tpl.required_credentials.length === 0
                      ? 'No external credentials required'
                      : `Requires: ${tpl.required_credentials.join(', ')}`}
                  </span>
                </p>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setParams({ preview: tpl.slug })}
                    className="min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--fc-text-muted)] hover:text-[var(--fc-text)] hover:bg-[var(--fc-elevated)] active:bg-[var(--fc-elevated)] transition-colors"
                  >
                    Preview Graph
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleUseTemplate(tpl)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 text-xs font-semibold bg-[#EA4B71]/10 hover:bg-[#EA4B71]/20 text-[#D63B61] dark:text-[#FFB3C7] active:scale-[0.98] transition-all"
                  >
                    <span>Use Template</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <Modal
        open={Boolean(previewTemplate)}
        onClose={() => setParams({})}
        title={previewTemplate?.name ?? ''}
        description={previewTemplate?.description}
        maxWidthClass="max-w-2xl"
      >
        {previewTemplate && (
          <div className="space-y-5">
            <div className="text-xs text-[var(--fc-text-muted)] flex flex-wrap gap-2">
              <span>{previewTemplate.category}</span>
              <span aria-hidden="true">·</span>
              <span>{previewTemplate.difficulty}</span>
              <span aria-hidden="true">·</span>
              <span>{previewTemplate.nodes.length} nodes</span>
              <span aria-hidden="true">·</span>
              <span>{previewTemplate.edges.length} connections</span>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[var(--fc-text)]">Workflow Steps</p>
              <div className="divide-y divide-[var(--fc-border)] border border-[var(--fc-border)] rounded-xl overflow-hidden">
                {previewTemplate.nodes.map((node, i) => (
                  <div key={node.id} className="px-4 py-2.5 flex items-center justify-between text-xs bg-[var(--fc-bg)]">
                    <span className="font-medium text-[var(--fc-text)]">
                      {i + 1}. {node.data.label}
                    </span>
                    <span className="font-mono-tabular text-[var(--fc-text-muted)]">{node.data.nodeType}</span>
                  </div>
                ))}
              </div>
            </div>

            {previewTemplate.required_credentials.length > 0 && (
              <p className="text-xs text-[#B45309] dark:text-[#FBBF24]">
                External credentials required for live execution: {previewTemplate.required_credentials.join(', ')}.
              </p>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setParams({})}
                className="px-4 py-2 rounded-lg border border-[var(--fc-border-strong)] text-xs font-medium"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const tpl = previewTemplate;
                  setParams({});
                  void handleUseTemplate(tpl);
                }}
                className="px-4 py-2 rounded-lg bg-[#EA4B71] hover:bg-[#D63B61] text-white text-xs font-medium"
              >
                Create Editable Copy
              </button>
            </div>
          </div>
        )}
      </Modal>
    </DashboardLayout>
  );
}
