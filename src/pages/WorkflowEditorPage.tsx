import {
  addEdge,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Grid3X3,
  Loader2,
  PanelLeft,
  PanelRight,
  Play,
  Redo2,
  Save,
  Search,
  Square,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BackendStatusBanner } from '../components/BackendStatusBanner';
import { NodeIcon } from '../components/NodeIcon';
import { CATEGORY_META, getNodeDefinition, NODE_LIBRARY } from '../nodes/registry';
import { credentialApi, executionApi, extractApiError, integrationApi, workflowApi } from '../services/api';
import { useAppStore } from '../stores/appStore';
import type {
  NodeCategory,
  WorkflowExecutionRecord,
  WorkflowGraphEdge,
  WorkflowGraphNode,
  WorkflowRecord,
} from '../types';
import { suggestVariables, validateExpressionSyntax } from '../utils/expression';
import {
  isGeminiNodeType,
  isPresetGeminiModel,
  normalizeGeminiModelSelection,
  normalizeWorkflowNodesGeminiModels,
  validateGeminiModelConfig,
} from '../utils/geminiModels';
import { validateWorkflowGraph, type EnvCredentialValidationContext } from '../utils/graphValidation';
import { FlowCraftNode, type FlowCraftCanvasNode } from '../workflow/FlowCraftNode';

const nodeTypes = { flowcraftNode: FlowCraftNode };

const STARTER_NODES: FlowCraftCanvasNode[] = [
  {
    id: 'trigger_1',
    type: 'flowcraftNode',
    position: { x: 80, y: 180 },
    data: {
      label: 'Manual Trigger',
      nodeType: 'manual_trigger',
      config: { sample_payload: '{"name": "Ada", "email": "ada@example.local"}' },
    },
  },
  {
    id: 'set_2',
    type: 'flowcraftNode',
    position: { x: 370, y: 180 },
    data: {
      label: 'Set Fields',
      nodeType: 'set_fields',
      config: { fields: '{"greeting": "Welcome to FlowCraft AI"}', keep_input: true },
    },
  },
  {
    id: 'log_3',
    type: 'flowcraftNode',
    position: { x: 660, y: 180 },
    data: {
      label: 'Log Output',
      nodeType: 'log_output',
      config: { label: 'result', message: '{{nodes.set_2.output}}' },
    },
  },
];

const STARTER_EDGES: Edge[] = [
  { id: 'e-trigger_1-set_2', source: 'trigger_1', target: 'set_2', type: 'smoothstep', animated: true },
  { id: 'e-set_2-log_3', source: 'set_2', target: 'log_3', type: 'smoothstep', animated: true },
];

function EditorInner() {
  const { id } = useParams();
  const navigate = useNavigate();
  const reactFlow = useReactFlow();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const health = useAppStore((s) => s.backendHealth);
  const accessToken = useAppStore((s) => s.accessToken);
  const localDrafts = useAppStore((s) => s.localDrafts);
  const saveLocalDraft = useAppStore((s) => s.saveLocalDraft);
  const recentNodeTypes = useAppStore((s) => s.recentNodeTypes);
  const pushRecentNodeType = useAppStore((s) => s.pushRecentNodeType);
  const pushToast = useAppStore((s) => s.pushToast);

  const runInFlightRef = useRef(false);
  const isConnected = (health.status === 'ok' || health.status === 'degraded') && Boolean(accessToken);
  const isNew = !id || id === 'new';

  const [workflowId, setWorkflowId] = useState<string>(isNew ? `local-${Date.now()}` : id!);
  const [name, setName] = useState('Untitled Workflow');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive' | 'archived'>('inactive');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [activeExecution, setActiveExecution] = useState<WorkflowExecutionRecord | null>(null);
  const [nodeTestOutput, setNodeTestOutput] = useState<Record<string, unknown> | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  const [nodes, setNodes, onNodesChange] = useNodesState<FlowCraftCanvasNode>(STARTER_NODES);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(STARTER_EDGES);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>('trigger_1');
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [bottomOpen, setBottomOpen] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [libSearch, setLibSearch] = useState('');
  const [libCategory, setLibCategory] = useState<'all' | NodeCategory>('all');
  const [clipboardNode, setClipboardNode] = useState<FlowCraftCanvasNode | null>(null);

  // Undo / redo history stacks
  const [past, setPast] = useState<Array<{ nodes: FlowCraftCanvasNode[]; edges: Edge[] }>>([]);
  const [future, setFuture] = useState<Array<{ nodes: FlowCraftCanvasNode[]; edges: Edge[] }>>([]);

  const credentialsQuery = useQuery({
    queryKey: ['credentials'],
    queryFn: () => credentialApi.list(),
    enabled: isConnected,
  });

  const integrationsQuery = useQuery({
    queryKey: ['integrations-status'],
    queryFn: () => integrationApi.list(),
    enabled: isConnected,
  });

  const geminiDefaultModel = useMemo(() => {
    const geminiItem = (integrationsQuery.data ?? []).find((item) => item.key === 'gemini');
    return geminiItem?.default_model?.trim() || '';
  }, [integrationsQuery.data]);

  const envAvailability: EnvCredentialValidationContext = useMemo(() => {
    const items = integrationsQuery.data ?? [];
    const statusMap = new Map(items.map((item) => [item.key, item]));
    const geminiItem = statusMap.get('gemini');
    const gmailItem = statusMap.get('gmail_oauth2');
    const geminiConfigured = Boolean(geminiItem?.configured ?? health.gemini_configured);
    const gmailConfigured = Boolean(gmailItem?.configured ?? health.gmail_configured);
    return {
      isConnected,
      statusLoaded: integrationsQuery.isSuccess,
      gemini: {
        configured: geminiConfigured,
        canUseEnv: Boolean(geminiConfigured && geminiItem?.can_use_env),
      },
      gmail_oauth2: {
        configured: gmailConfigured,
        canUseEnv: Boolean(gmailConfigured && gmailItem?.can_use_env),
      },
    };
  }, [integrationsQuery.data, integrationsQuery.isSuccess, health.gemini_configured, health.gmail_configured, isConnected]);

  // Load workflow record
  useEffect(() => {
    if (isNew) {
      setWorkflowId(`local-${Date.now()}`);
      setName('Untitled Workflow');
      setDescription('');
      setStatus('inactive');
      setNodes(STARTER_NODES);
      setEdges(STARTER_EDGES);
      setDirty(false);
      return;
    }

    if (isConnected && !id!.startsWith('local-')) {
      void workflowApi
        .get(id!)
        .then((wf) => {
          setWorkflowId(wf.id);
          setName(wf.name);
          setDescription(wf.description);
          setStatus(wf.status);
          const { nodes: normalizedNodes, changedCount } = normalizeWorkflowNodesGeminiModels(wf.nodes);
          setNodes(
            normalizedNodes.map((n) => ({
              id: n.id,
              type: 'flowcraftNode',
              position: n.position,
              data: n.data,
            }))
          );
          setEdges(
            wf.edges.map((e) => ({
              id: e.id,
              source: e.source,
              target: e.target,
              sourceHandle: e.sourceHandle ?? undefined,
              targetHandle: e.targetHandle ?? undefined,
              label: e.label,
              type: 'smoothstep',
              animated: true,
            }))
          );
          setDirty(changedCount > 0);
          if (changedCount > 0) {
            pushToast({
              title: 'Normalized Gemini model ID',
              description: `Converted ${changedCount} legacy model label(s) to valid model ID(s).`,
              variant: 'info',
            });
          }
        })
        .catch((err) => {
          pushToast({ title: 'Could not load workflow', description: extractApiError(err), variant: 'error' });
        });
      return;
    }

    const draft = localDrafts.find((w) => w.id === id);
    if (draft) {
      setWorkflowId(draft.id);
      setName(draft.name);
      setDescription(draft.description);
      setStatus(draft.status);
      const { nodes: normalizedNodes, changedCount } = normalizeWorkflowNodesGeminiModels(draft.nodes);
      setNodes(
        normalizedNodes.map((n) => ({
          id: n.id,
          type: 'flowcraftNode',
          position: n.position,
          data: n.data,
        }))
      );
      setEdges(
        draft.edges.map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          sourceHandle: e.sourceHandle ?? undefined,
          targetHandle: e.targetHandle ?? undefined,
          label: e.label,
          type: 'smoothstep',
          animated: true,
        }))
      );
      setDirty(changedCount > 0);
      if (changedCount > 0) {
        pushToast({
          title: 'Normalized Gemini model ID',
          description: `Converted ${changedCount} legacy model label(s) to valid model ID(s).`,
          variant: 'info',
        });
      }
    }
  }, [id, isNew, isConnected]); // eslint-disable-line react-hooks/exhaustive-deps

  const pushHistory = useCallback(() => {
    setPast((p) => [...p.slice(-24), { nodes, edges }]);
    setFuture([]);
    setDirty(true);
  }, [nodes, edges]);

  const handleUndo = useCallback(() => {
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [{ nodes, edges }, ...f]);
    setNodes(previous.nodes);
    setEdges(previous.edges);
    setDirty(true);
  }, [past, nodes, edges, setNodes, setEdges]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, { nodes, edges }]);
    setNodes(next.nodes);
    setEdges(next.edges);
    setDirty(true);
  }, [future, nodes, edges, setNodes, setEdges]);

  const onConnect = useCallback(
    (connection: Connection) => {
      pushHistory();
      setEdges((eds) =>
        addEdge(
          {
            ...connection,
            type: 'smoothstep',
            animated: true,
            label: connection.sourceHandle && connection.sourceHandle !== 'default' ? connection.sourceHandle : undefined,
          },
          eds
        )
      );
    },
    [pushHistory, setEdges]
  );

  const addNodeByType = useCallback(
    (nodeType: string, pos?: { x: number; y: number }) => {
      const def = getNodeDefinition(nodeType);
      const defaults: Record<string, unknown> = {};
      for (const p of def.parameters) {
        if (p.defaultValue !== undefined) defaults[p.key] = p.defaultValue;
      }
      const newId = `${nodeType}_${Date.now().toString(36).slice(-4)}`;
      const position = pos ?? { x: 240 + nodes.length * 35, y: 140 + (nodes.length % 4) * 55 };
      const newNode: FlowCraftCanvasNode = {
        id: newId,
        type: 'flowcraftNode',
        position,
        data: { label: def.name, nodeType, config: defaults },
      };
      pushHistory();
      setNodes((nds) => [...nds, newNode]);
      setSelectedNodeId(newId);
      setRightOpen(true);
      pushRecentNodeType(nodeType);
    },
    [nodes.length, pushHistory, setNodes, pushRecentNodeType]
  );

  const handleDrop = useCallback(
    (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      const nodeType = event.dataTransfer.getData('application/flowcraft-node');
      if (!nodeType) return;
      const position = reactFlow.screenToFlowPosition({ x: event.clientX, y: event.clientY });
      addNodeByType(nodeType, position);
    },
    [reactFlow, addNodeByType]
  );

  const serializeGraph = useCallback((): { nodes: WorkflowGraphNode[]; edges: WorkflowGraphEdge[] } => {
    const rawNodes: WorkflowGraphNode[] = nodes.map((n) => ({
      id: n.id,
      type: 'flowcraftNode',
      position: n.position,
      data: {
        label: n.data.label,
        nodeType: n.data.nodeType,
        description: n.data.description,
        config: n.data.config ?? {},
        credentialId: n.data.credentialId ?? null,
      },
    }));
    const { nodes: normalizedNodes } = normalizeWorkflowNodesGeminiModels(rawNodes);
    return {
      nodes: normalizedNodes,
      edges: edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        sourceHandle: e.sourceHandle ?? null,
        targetHandle: e.targetHandle ?? null,
        label: typeof e.label === 'string' ? e.label : undefined,
      })),
    };
  }, [nodes, edges]);

  const handleSave = useCallback(async (): Promise<{ ok: true; id: string } | { ok: false; error: string }> => {
    setSaving(true);
    const graph = serializeGraph();
    try {
      if (isConnected) {
        if (isNew || workflowId.startsWith('local-')) {
          const created = await workflowApi.create({
            name,
            description,
            status,
            nodes: graph.nodes,
            edges: graph.edges,
          });
          setWorkflowId(created.id);
          setDirty(false);
          pushToast({ title: 'Saved to Django database', variant: 'success' });
          navigate(`/app/workflows/${created.id}`, { replace: true });
          return { ok: true, id: created.id };
        } else {
          await workflowApi.update(workflowId, {
            name,
            description,
            status,
            nodes: graph.nodes,
            edges: graph.edges,
          });
          setDirty(false);
          pushToast({ title: 'Workflow saved', variant: 'success' });
          return { ok: true, id: workflowId };
        }
      } else {
        const now = new Date().toISOString();
        const record: WorkflowRecord = {
          id: workflowId,
          name,
          description,
          status,
          tags: ['preview-draft'],
          version: 1,
          nodes: graph.nodes,
          edges: graph.edges,
          node_count: graph.nodes.length,
          last_execution_at: null,
          last_execution_status: null,
          created_at: now,
          updated_at: now,
          is_local_draft: true,
        };
        saveLocalDraft(record);
        setDirty(false);
        pushToast({
          title: 'Saved as local preview draft',
          description: 'Stored in your browser. Connect Django to persist in PostgreSQL/SQLite.',
          variant: 'info',
        });
        if (isNew) {
          navigate(`/app/workflows/${workflowId}`, { replace: true });
        }
        return { ok: true, id: workflowId };
      }
    } catch (err) {
      const msg = extractApiError(err);
      pushToast({ title: 'Save failed', description: msg, variant: 'error' });
      return { ok: false, error: msg };
    } finally {
      setSaving(false);
    }
  }, [serializeGraph, isConnected, isNew, workflowId, name, description, status, pushToast, navigate, saveLocalDraft]);

  // Autosave debounce (only for already-saved workflows)
  useEffect(() => {
    if (!dirty || isNew) return;
    const t = window.setTimeout(() => {
      void handleSave();
    }, 3500);
    return () => window.clearTimeout(t);
  }, [dirty, isNew, handleSave]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSave();
        return;
      }
      if (typing) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c' && selectedNodeId) {
        const found = nodes.find((n) => n.id === selectedNodeId);
        if (found) setClipboardNode(found);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v' && clipboardNode) {
        e.preventDefault();
        const copyId = `${clipboardNode.data.nodeType}_${Date.now().toString(36).slice(-4)}`;
        pushHistory();
        setNodes((nds) => [
          ...nds,
          {
            ...clipboardNode,
            id: copyId,
            position: { x: clipboardNode.position.x + 48, y: clipboardNode.position.y + 48 },
            selected: false,
          },
        ]);
        setSelectedNodeId(copyId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSave, handleUndo, handleRedo, selectedNodeId, nodes, clipboardNode, pushHistory, setNodes]);

  const validation = useMemo(() => {
    const g = serializeGraph();
    return validateWorkflowGraph(g.nodes, g.edges, envAvailability);
  }, [serializeGraph, envAvailability]);

  const applyExecutionSnapshot = useCallback(
    (execution: WorkflowExecutionRecord) => {
      setActiveExecution(execution);
      const nodeResults = execution.node_executions ?? [];
      setNodes((nds) =>
        nds.map((n) => {
          const match = nodeResults.find((r) => r.node_id === n.id);
          return match
            ? {
                ...n,
                data: {
                  ...n.data,
                  executionStatus: match.status,
                  executionDurationMs: match.duration_ms ?? undefined,
                  lastError: match.error_message,
                },
              }
            : n;
        })
      );
      if (execution.status === 'failed' && execution.error_summary) {
        setRunError(execution.error_summary);
      } else if (execution.status === 'cancelled') {
        setRunError(execution.error_summary ?? 'Execution cancelled.');
      }
    },
    [setNodes]
  );

  // Automatically poll active (pending / running) executions and stop on terminal state or unmount
  const activeExecutionId = activeExecution?.id ?? null;
  const activeExecutionStatus = activeExecution?.status ?? null;
  useEffect(() => {
    if (!isConnected || !activeExecutionId) return;
    if (activeExecutionStatus !== 'pending' && activeExecutionStatus !== 'running') return;

    let cancelled = false;
    let timerId: number | null = null;
    let consecutiveErrors = 0;

    const poll = async () => {
      if (cancelled) return;
      try {
        const latest = await executionApi.get(activeExecutionId);
        if (cancelled) return;
        consecutiveErrors = 0;
        applyExecutionSnapshot(latest);

        if (latest.status === 'pending' || latest.status === 'running') {
          timerId = window.setTimeout(() => void poll(), 1500);
          return;
        }

        setRunning(false);
        runInFlightRef.current = false;
        pushToast({
          title: `Execution ${latest.status}`,
          description:
            latest.error_summary ??
            (latest.status === 'completed'
              ? `Completed in ${latest.duration_ms ?? 0} ms`
              : `Finished with status ${latest.status}`),
          variant:
            latest.status === 'completed'
              ? 'success'
              : latest.status === 'cancelled'
                ? 'info'
                : 'error',
        });
      } catch (err) {
        if (cancelled) return;
        consecutiveErrors += 1;
        if (consecutiveErrors >= 5) {
          const msg = `Lost connection while checking execution status: ${extractApiError(err)}`;
          setRunError(msg);
          setRunning(false);
          runInFlightRef.current = false;
          pushToast({ title: 'Status polling stopped', description: msg, variant: 'error' });
          return;
        }
        timerId = window.setTimeout(() => void poll(), 2500);
      }
    };

    timerId = window.setTimeout(() => void poll(), 1000);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [isConnected, activeExecutionId, activeExecutionStatus, applyExecutionSnapshot, pushToast]);

  const handleRun = async () => {
    if (runInFlightRef.current) return;
    if (!isConnected) {
      setBottomOpen(true);
      pushToast({
        title: 'Execution disabled in preview mode',
        description: 'Start the Django backend and sign in to run workflows.',
        variant: 'warning',
      });
      return;
    }
    if (!validation.valid) {
      setBottomOpen(true);
      pushToast({ title: 'Fix graph validation errors first', variant: 'error' });
      return;
    }
    runInFlightRef.current = true;
    setRunning(true);
    setRunError(null);
    setBottomOpen(true);
    let keepPolling = false;
    try {
      const saveResult = await handleSave();
      if (!saveResult.ok) {
        setRunError(`Could not save workflow before running: ${saveResult.error}`);
        return;
      }
      const execution = await workflowApi.execute(saveResult.id, {});
      applyExecutionSnapshot(execution);
      if (execution.status === 'pending' || execution.status === 'running') {
        keepPolling = true;
        pushToast({
          title: 'Execution queued',
          description: 'Tracking live progress automatically...',
          variant: 'info',
        });
      } else {
        pushToast({
          title: `Execution ${execution.status}`,
          description: execution.error_summary ?? `Completed in ${execution.duration_ms ?? 0} ms`,
          variant:
            execution.status === 'completed'
              ? 'success'
              : execution.status === 'cancelled'
                ? 'info'
                : 'error',
        });
      }
    } catch (err) {
      const msg = extractApiError(err);
      setRunError(msg);
      pushToast({ title: 'Execution failed', description: msg, variant: 'error' });
    } finally {
      if (!keepPolling) {
        runInFlightRef.current = false;
        setRunning(false);
      }
    }
  };

  const handleStop = async () => {
    if (!activeExecution || !isConnected) return;
    try {
      const updated = await executionApi.cancel(activeExecution.id);
      applyExecutionSnapshot(updated);
      if (updated.status === 'cancelled') {
        runInFlightRef.current = false;
        setRunning(false);
      }
      pushToast({
        title: updated.status === 'cancelled' ? 'Execution cancelled' : 'Cancellation requested',
        variant: 'info',
      });
    } catch (err) {
      const msg = extractApiError(err);
      setRunError(msg);
      pushToast({ title: 'Cancel failed', description: msg, variant: 'error' });
    }
  };

  const handleTestNode = async () => {
    if (!selectedNodeId) return;
    if (!isConnected) {
      pushToast({ title: 'Backend required to test nodes', variant: 'warning' });
      return;
    }
    setRunError(null);
    setBottomOpen(true);
    try {
      let targetId = workflowId;
      if (isNew || workflowId.startsWith('local-') || dirty) {
        const saveResult = await handleSave();
        if (!saveResult.ok) {
          setRunError(`Could not save workflow before testing node: ${saveResult.error}`);
          return;
        }
        targetId = saveResult.id;
      }
      const res = await workflowApi.testNode(targetId, { node_id: selectedNodeId, input: {} });
      setNodeTestOutput(res);
      pushToast({ title: 'Node test complete', variant: 'success' });
    } catch (err) {
      const msg = extractApiError(err);
      setRunError(msg);
      pushToast({ title: 'Node test failed', description: msg, variant: 'error' });
    }
  };

  const handleExport = () => {
    const graph = serializeGraph();
    const payload = { name, description, nodes: graph.nodes, edges: graph.edges };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'workflow'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ title: 'Workflow exported (no secrets)', variant: 'success' });
  };

  const handleImport = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as {
        name?: string;
        description?: string;
        nodes?: WorkflowGraphNode[];
        edges?: WorkflowGraphEdge[];
      };
      pushHistory();
      if (parsed.name) setName(parsed.name);
      if (parsed.description) setDescription(parsed.description);
      if (Array.isArray(parsed.nodes)) {
        const { nodes: normalizedNodes } = normalizeWorkflowNodesGeminiModels(parsed.nodes);
        setNodes(normalizedNodes.map((n) => ({ ...n, type: 'flowcraftNode' })));
      }
      if (Array.isArray(parsed.edges)) {
        setEdges(
          parsed.edges.map((e) => ({
            ...e,
            sourceHandle: e.sourceHandle ?? undefined,
            targetHandle: e.targetHandle ?? undefined,
            type: 'smoothstep',
            animated: true,
          }))
        );
      }
      pushToast({ title: 'Graph imported onto canvas', variant: 'success' });
    } catch (err) {
      pushToast({ title: 'Invalid JSON file', description: extractApiError(err), variant: 'error' });
    }
  };

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) ?? null;
  const selectedDef = selectedNode ? getNodeDefinition(selectedNode.data.nodeType) : null;

  const updateSelectedNodeData = (patch: Partial<FlowCraftCanvasNode['data']>) => {
    if (!selectedNodeId) return;
    setDirty(true);
    setNodes((nds) =>
      nds.map((n) => (n.id === selectedNodeId ? { ...n, data: { ...n.data, ...patch } } : n))
    );
  };

  const updateSelectedConfig = (key: string, value: unknown) => {
    if (!selectedNode) return;
    const nextValue =
      key === 'model' && isGeminiNodeType(selectedNode.data.nodeType)
        ? normalizeGeminiModelSelection(value).value
        : value;
    updateSelectedNodeData({
      config: { ...(selectedNode.data.config ?? {}), [key]: nextValue },
    });
  };

  const filteredLibrary = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    return NODE_LIBRARY.filter((n) => {
      const catOk = libCategory === 'all' || n.category === libCategory;
      const qOk = !q || n.name.toLowerCase().includes(q) || n.description.toLowerCase().includes(q);
      return catOk && qOk;
    });
  }, [libSearch, libCategory]);

  const upstreamSuggestions = useMemo(
    () =>
      suggestVariables(
        nodes
          .filter((n) => n.id !== selectedNodeId)
          .map((n) => ({ id: n.id, label: n.data.label }))
      ),
    [nodes, selectedNodeId]
  );

  return (
    <div className="h-screen flex flex-col surface-base overflow-hidden">
      <BackendStatusBanner compact={false} />

      {/* Editor Top Toolbar */}
      <header className="h-14 px-3 border-b border-[var(--fc-border)] bg-[var(--fc-sidebar)] flex items-center justify-between gap-3 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-2 min-w-0 shrink-0">
          <Link
            to="/app/workflows"
            className="p-2 rounded-lg text-[var(--fc-text-muted)] hover:text-[var(--fc-text)] hover:bg-[var(--fc-elevated)]"
            title="Back to workflows"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setDirty(true);
            }}
            aria-label="Workflow name"
            className="bg-transparent text-sm font-semibold text-[var(--fc-text)] px-2 py-1 rounded-md hover:bg-[var(--fc-elevated)] focus:bg-[var(--fc-bg)] focus:outline-none border border-transparent focus:border-[#8B5CF6] w-[160px] sm:w-[220px]"
          />
          {dirty && <span className="text-[11px] text-[#F59E0B] whitespace-nowrap">Unsaved</span>}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button type="button" onClick={handleUndo} disabled={past.length === 0} className="p-2 rounded-lg text-[var(--fc-text-muted)] hover:bg-[var(--fc-elevated)] disabled:opacity-35" title="Undo (Ctrl+Z)">
            <Undo2 className="w-4 h-4" />
          </button>
          <button type="button" onClick={handleRedo} disabled={future.length === 0} className="p-2 rounded-lg text-[var(--fc-text-muted)] hover:bg-[var(--fc-elevated)] disabled:opacity-35" title="Redo (Ctrl+Shift+Z)">
            <Redo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setSnapToGrid((v) => !v)}
            className={`p-2 rounded-lg transition-colors ${snapToGrid ? 'text-[#8B5CF6] bg-[#8B5CF6]/12' : 'text-[var(--fc-text-muted)] hover:bg-[var(--fc-elevated)]'}`}
            title="Snap to grid"
          >
            <Grid3X3 className="w-4 h-4" />
          </button>

          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleImport(f); e.target.value = ''; }} />
          <button type="button" onClick={() => fileRef.current?.click()} className="p-2 rounded-lg text-[var(--fc-text-muted)] hover:bg-[var(--fc-elevated)]" title="Import JSON">
            <Upload className="w-4 h-4" />
          </button>
          <button type="button" onClick={handleExport} className="p-2 rounded-lg text-[var(--fc-text-muted)] hover:bg-[var(--fc-elevated)]" title="Export JSON">
            <Download className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              setStatus((s) => (s === 'active' ? 'inactive' : 'active'));
              setDirty(true);
            }}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              status === 'active'
                ? 'border-[#22C55E]/40 text-[#16A34A] dark:text-[#22C55E] bg-[#22C55E]/10'
                : 'border-[var(--fc-border-strong)] text-[var(--fc-text-muted)]'
            }`}
          >
            {status === 'active' ? 'Active' : 'Inactive'}
          </button>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--fc-border-strong)] bg-[var(--fc-card)] hover:bg-[var(--fc-elevated)] text-xs font-medium whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving' : isConnected ? 'Save' : 'Save Draft'}</span>
          </button>

          {running ? (
            <button
              type="button"
              onClick={() => void handleStop()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#EF4444] text-white text-xs font-medium whitespace-nowrap shrink-0"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleRun()}
              title={isConnected ? 'Execute workflow via Django engine' : 'Connect Django backend to run workflows'}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                isConnected
                  ? 'bg-[#8B5CF6] hover:bg-[#7C3AED] text-white'
                  : 'bg-[var(--fc-elevated)] text-[var(--fc-text-muted)] border border-[var(--fc-border-strong)]'
              }`}
            >
              <Play className="w-3.5 h-3.5" />
              <span>{isConnected ? 'Run Workflow' : 'Run (Offline)'}</span>
            </button>
          )}

          <button type="button" onClick={() => setLeftOpen((v) => !v)} className="p-2 rounded-lg text-[var(--fc-text-muted)] hover:bg-[var(--fc-elevated)]" title="Toggle node library">
            <PanelLeft className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => setRightOpen((v) => !v)} className="p-2 rounded-lg text-[var(--fc-text-muted)] hover:bg-[var(--fc-elevated)]" title="Toggle inspector">
            <PanelRight className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main 3-Panel Editor Workspace */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Left Node Library */}
        {leftOpen && (
          <aside className="w-[260px] max-w-[78vw] border-r border-[var(--fc-border)] bg-[var(--fc-sidebar)] flex flex-col shrink-0 z-20 absolute md:static inset-y-0 left-0 shadow-2xl md:shadow-none">
            <div className="p-3 border-b border-[var(--fc-border)] space-y-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[var(--fc-text-subtle)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={libSearch}
                  onChange={(e) => setLibSearch(e.target.value)}
                  placeholder="Search 34 nodes..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border)] text-xs focus:outline-none focus:border-[#8B5CF6]"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {(['all', 'trigger', 'ai', 'logic', 'data', 'communication', 'http', 'utility'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setLibCategory(cat)}
                    className={`px-2 py-0.5 rounded text-[11px] capitalize transition-colors ${
                      libCategory === cat
                        ? 'bg-[#8B5CF6]/18 text-[#7C3AED] dark:text-[#C4B5FD] font-medium'
                        : 'text-[var(--fc-text-muted)] hover:text-[var(--fc-text)]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
              {!libSearch && libCategory === 'all' && recentNodeTypes.length > 0 && (
                <div>
                  <p className="text-[11px] font-medium text-[var(--fc-text-subtle)] px-1.5 mb-1.5">Recently Used</p>
                  <div className="flex flex-wrap gap-1.5 px-1">
                    {recentNodeTypes.map((rt) => {
                      const d = getNodeDefinition(rt);
                      return (
                        <button
                          key={rt}
                          type="button"
                          onClick={() => addNodeByType(rt)}
                          className="text-[11px] px-2 py-1 rounded-md border border-[var(--fc-border)] bg-[var(--fc-card)] hover:border-[#8B5CF6]/50 text-[var(--fc-text)]"
                        >
                          {d.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-1">
                {filteredLibrary.map((item) => (
                  <button
                    key={item.type}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/flowcraft-node', item.type);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onClick={() => addNodeByType(item.type)}
                    className="w-full text-left flex items-start gap-2.5 p-2 rounded-lg hover:bg-[var(--fc-elevated)] transition-colors cursor-grab active:cursor-grabbing"
                  >
                    <span
                      className="w-7 h-7 rounded-md flex items-center justify-center shrink-0 mt-0.5"
                      style={{ backgroundColor: `${item.color}1F`, color: item.color }}
                    >
                      <NodeIcon name={item.icon} className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[var(--fc-text)] truncate">{item.name}</p>
                      <p className="text-[11px] text-[var(--fc-text-muted)] truncate">{CATEGORY_META[item.category].label}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </aside>
        )}

        {/* Center Canvas + Bottom Drawer */}
        <div className="flex-1 flex flex-col min-w-0 relative">
          <div
            ref={wrapperRef}
            className="flex-1 min-h-0"
            onDrop={handleDrop}
            onDragOver={(e) => e.preventDefault()}
          >
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onNodeClick={(_, node) => {
                setSelectedNodeId(node.id);
                setRightOpen(true);
              }}
              onPaneClick={() => setSelectedNodeId(null)}
              snapToGrid={snapToGrid}
              snapGrid={[16, 16]}
              fitView
              deleteKeyCode={['Backspace', 'Delete']}
            >
              <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="var(--fc-dot-grid)" />
              <Controls />
              <MiniMap
                nodeColor={(n) => getNodeDefinition(String((n.data as Record<string, unknown>)?.nodeType ?? '')).color}
                maskColor="rgba(8, 9, 15, 0.72)"
              />
            </ReactFlow>
          </div>

          {/* Bottom Execution / Validation Drawer */}
          <div className="border-t border-[var(--fc-border)] bg-[var(--fc-sidebar)] shrink-0">
            <button
              type="button"
              onClick={() => setBottomOpen((v) => !v)}
              className="w-full h-10 px-4 flex items-center justify-between text-xs text-[var(--fc-text-muted)] hover:text-[var(--fc-text)]"
            >
              <span className="flex items-center gap-3">
                <span className="font-semibold text-[var(--fc-text)]">Execution & Validation</span>
                <span className="font-mono-tabular">
                  {validation.valid ? 'DAG valid' : `${validation.errors.length} validation error(s)`}
                </span>
                {activeExecution && (
                  <span className="font-mono-tabular">
                    · Last run: {activeExecution.status} ({activeExecution.duration_ms ?? 0} ms)
                  </span>
                )}
              </span>
              {bottomOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
            </button>

            {bottomOpen && (
              <div className="h-[220px] overflow-y-auto px-4 pb-4 pt-1 border-t border-[var(--fc-border)] grid md:grid-cols-2 gap-4 text-xs">
                <div className="space-y-2">
                  <p className="font-semibold text-[var(--fc-text)]">Graph Checks</p>
                  {validation.errors.length === 0 ? (
                    <p className="text-[#16A34A] dark:text-[#22C55E]">
                      Valid DAG · Execution order: <span className="font-mono-tabular">{validation.executionOrder.join(' → ')}</span>
                    </p>
                  ) : (
                    <ul className="space-y-1 text-[#DC2626] dark:text-[#F87171]">
                      {validation.errors.map((err) => (
                        <li key={err}>• {err}</li>
                      ))}
                    </ul>
                  )}
                  {validation.warnings.map((w) => (
                    <p key={w} className="text-[#B45309] dark:text-[#FBBF24]">• {w}</p>
                  ))}
                  {integrationsQuery.isError && (
                    <p className="text-[#DC2626] dark:text-[#F87171]">
                      • Could not load integration status: {extractApiError(integrationsQuery.error)}
                    </p>
                  )}
                  {!isConnected && (
                    <p className="text-[var(--fc-text-muted)] pt-2">
                      Real node execution requires the local Django engine. No fake timers or simulated outputs are used in preview mode.
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="font-semibold text-[var(--fc-text)]">Output & Logs (JSON)</p>
                  {runError && (
                    <div className="p-2.5 rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 text-[#DC2626] dark:text-[#FCA5A5] font-mono-tabular text-[11px]">
                      {runError}
                    </div>
                  )}
                  {running ? (
                    <div className="flex items-center gap-2 text-[var(--fc-text-muted)]">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Executing in Django...
                    </div>
                  ) : activeExecution ? (
                    <pre className="p-3 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border)] font-mono-tabular text-[11px] overflow-x-auto max-h-[160px]">
                      {JSON.stringify(activeExecution, null, 2)}
                    </pre>
                  ) : nodeTestOutput ? (
                    <pre className="p-3 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border)] font-mono-tabular text-[11px] overflow-x-auto max-h-[160px]">
                      {JSON.stringify(nodeTestOutput, null, 2)}
                    </pre>
                  ) : !runError ? (
                    <p className="text-[var(--fc-text-subtle)]">
                      Run the workflow or test a node when connected to inspect real JSON output.
                    </p>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Node Configuration Panel */}
        {rightOpen && (
          <aside className="w-[310px] max-w-[85vw] border-l border-[var(--fc-border)] bg-[var(--fc-sidebar)] flex flex-col shrink-0 z-20 absolute md:static inset-y-0 right-0 shadow-2xl md:shadow-none">
            {!selectedNode || !selectedDef ? (
              <div className="p-6 text-xs text-[var(--fc-text-muted)] leading-relaxed">
                Select any node on the canvas to edit its parameters, bind expressions, choose credentials, or test it against the Django backend.
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-4 space-y-5">
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-[var(--fc-border)]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                      style={{ backgroundColor: `${selectedDef.color}20`, color: selectedDef.color }}
                    >
                      <NodeIcon name={selectedDef.icon} className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--fc-text)] truncate">{selectedDef.name}</p>
                      <p className="text-[11px] font-mono-tabular text-[var(--fc-text-subtle)] truncate">id: {selectedNode.id}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const copyId = `${selectedNode.data.nodeType}_${Date.now().toString(36).slice(-4)}`;
                        pushHistory();
                        setNodes((nds) => [
                          ...nds,
                          {
                            ...selectedNode,
                            id: copyId,
                            position: { x: selectedNode.position.x + 40, y: selectedNode.position.y + 40 },
                            selected: false,
                          },
                        ]);
                      }}
                      className="p-1.5 rounded-md text-[var(--fc-text-muted)] hover:bg-[var(--fc-elevated)]"
                      title="Duplicate node"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        pushHistory();
                        setNodes((nds) => nds.filter((n) => n.id !== selectedNode.id));
                        setEdges((eds) => eds.filter((e) => e.source !== selectedNode.id && e.target !== selectedNode.id));
                        setSelectedNodeId(null);
                      }}
                      className="p-1.5 rounded-md text-[#DC2626] dark:text-[#EF4444] hover:bg-[var(--fc-elevated)]"
                      title="Delete node"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Label & Description */}
                <div className="space-y-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--fc-text-muted)] mb-1">Node Name</label>
                    <input
                      value={selectedNode.data.label}
                      onChange={(e) => updateSelectedNodeData({ label: e.target.value })}
                      className="w-full px-3 py-1.5 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[var(--fc-text-muted)] mb-1">Notes</label>
                    <input
                      value={selectedNode.data.description ?? ''}
                      onChange={(e) => updateSelectedNodeData({ description: e.target.value })}
                      placeholder="Optional description..."
                      className="w-full px-3 py-1.5 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border)] text-xs"
                    />
                  </div>
                </div>

                {/* Dynamic Parameter Form */}
                <div className="space-y-3.5 pt-2 border-t border-[var(--fc-border)]">
                  <p className="text-[11px] font-semibold text-[var(--fc-text)]">Parameters</p>
                  {selectedDef.parameters.map((param) => {
                    const value = selectedNode.data.config?.[param.key] ?? param.defaultValue ?? '';
                    const exprCheck =
                      (param.type === 'expression' || param.type === 'textarea') && typeof value === 'string'
                        ? validateExpressionSyntax(value)
                        : null;

                    const envAvail = param.envFallbackIntegration
                      ? envAvailability[param.envFallbackIntegration]
                      : null;
                    const isConditionallyRequired = Boolean(
                      param.required ||
                        (param.envFallbackIntegration &&
                          isConnected &&
                          envAvailability.statusLoaded &&
                          !(envAvail?.configured && envAvail?.canUseEnv))
                    );
                    const credentialPlaceholder = (() => {
                      if (!isConnected) return 'Connect Django to load vault';
                      if (param.envFallbackIntegration && envAvailability.statusLoaded && envAvail) {
                        if (envAvail.configured && envAvail.canUseEnv) {
                          return 'Use default environment credentials';
                        }
                        if (envAvail.configured && !envAvail.canUseEnv) {
                          return 'Select credential (env default restricted)...';
                        }
                        return 'Select credential (not configured in .env)...';
                      }
                      return 'Select credential...';
                    })();

                    return (
                      <div key={param.key} className="space-y-1">
                        <label className="block text-[11px] font-medium text-[var(--fc-text-muted)]">
                          {param.label}
                          {isConditionallyRequired && <span className="text-[#EF4444] ml-0.5">*</span>}
                        </label>

                        {param.type === 'select' ? (() => {
                          const isGeminiModelField =
                            param.key === 'model' && isGeminiNodeType(selectedNode.data.nodeType);
                          const currentSelectValue = isGeminiModelField
                            ? normalizeGeminiModelSelection(value).value
                            : String(value);
                          const modelValidationError = isGeminiModelField
                            ? validateGeminiModelConfig(selectedNode.data.config?.[param.key])
                            : null;
                          const baseOptions = param.options ?? [];
                          const hasCurrentOption =
                            !isGeminiModelField ||
                            currentSelectValue === '' ||
                            isPresetGeminiModel(currentSelectValue) ||
                            baseOptions.some((opt) => opt.value === currentSelectValue);
                          return (
                            <div className="space-y-1">
                              <select
                                value={currentSelectValue}
                                onChange={(e) => updateSelectedConfig(param.key, e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-xs"
                              >
                                {baseOptions.map((opt) => (
                                  <option key={opt.value || '__default__'} value={opt.value}>
                                    {isGeminiModelField && opt.value === '' && geminiDefaultModel
                                      ? `Default (${geminiDefaultModel})`
                                      : opt.label}
                                  </option>
                                ))}
                                {!hasCurrentOption && (
                                  <option value={currentSelectValue}>
                                    {modelValidationError
                                      ? `${currentSelectValue} (invalid)`
                                      : `${currentSelectValue} (custom)`}
                                  </option>
                                )}
                              </select>
                              {modelValidationError && (
                                <p className="text-[10px] text-[#DC2626] dark:text-[#F87171]">
                                  {modelValidationError}
                                </p>
                              )}
                            </div>
                          );
                        })() : param.type === 'boolean' ? (
                          <label className="inline-flex items-center gap-2 text-xs text-[var(--fc-text)] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(value)}
                              onChange={(e) => updateSelectedConfig(param.key, e.target.checked)}
                              className="accent-[#8B5CF6]"
                            />
                            <span>Enabled</span>
                          </label>
                        ) : param.type === 'credential' ? (
                          <div className="space-y-1">
                            <select
                              value={String(value)}
                              onChange={(e) => updateSelectedConfig(param.key, e.target.value)}
                              className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-xs"
                            >
                              <option value="">{credentialPlaceholder}</option>
                              {(credentialsQuery.data ?? [])
                                .filter((c) => !param.credentialTypes || param.credentialTypes.includes(c.credential_type))
                                .map((c) => (
                                  <option key={c.id} value={c.id}>{c.name} ({c.masked_identifier})</option>
                                ))}
                            </select>
                            {param.envFallbackIntegration && isConnected && envAvailability.statusLoaded && envAvail && !String(value).trim() && (
                              envAvail.configured && envAvail.canUseEnv ? (
                                <p className="text-[10px] text-[#16A34A] dark:text-[#4ADE80]">
                                  Authorized to use backend .env credentials by default.
                                </p>
                              ) : envAvail.configured && !envAvail.canUseEnv ? (
                                <p className="text-[10px] text-[#D97706] dark:text-[#FBBF24]">
                                  Shared backend credentials are restricted to authorized accounts. Select or add a saved credential.
                                </p>
                              ) : (
                                <p className="text-[10px] text-[#DC2626] dark:text-[#F87171]">
                                  No default backend credential configured. Add one in the Credentials Vault.
                                </p>
                              )
                            )}
                          </div>
                        ) : param.type === 'textarea' || param.type === 'json' || param.type === 'expression' ? (
                          <textarea
                            rows={param.type === 'json' ? 4 : 3}
                            value={typeof value === 'string' ? value : JSON.stringify(value, null, 2)}
                            onChange={(e) => updateSelectedConfig(param.key, e.target.value)}
                            placeholder={param.placeholder}
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-xs font-mono-tabular leading-relaxed"
                          />
                        ) : (
                          <input
                            type={param.type === 'number' ? 'number' : 'text'}
                            value={String(value)}
                            min={param.min}
                            max={param.max}
                            onChange={(e) =>
                              updateSelectedConfig(
                                param.key,
                                param.type === 'number' ? Number(e.target.value) : e.target.value
                              )
                            }
                            placeholder={
                              param.key === 'model' &&
                              selectedDef.requiresCredential?.includes('gemini_api_key') &&
                              geminiDefaultModel
                                ? `Default: ${geminiDefaultModel}`
                                : param.placeholder
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg bg-[var(--fc-bg)] border border-[var(--fc-border-strong)] text-xs"
                          />
                        )}

                        {param.description && (
                          <p className="text-[10px] text-[var(--fc-text-subtle)]">{param.description}</p>
                        )}
                        {exprCheck && !exprCheck.valid && (
                          <p className="text-[10px] text-[#DC2626] dark:text-[#F87171]">
                            {exprCheck.errors.join(' ')}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Variable Suggestions */}
                <div className="pt-3 border-t border-[var(--fc-border)] space-y-2">
                  <p className="text-[11px] font-semibold text-[var(--fc-text)]">Safe Variables</p>
                  <div className="flex flex-wrap gap-1.5">
                    {upstreamSuggestions.slice(0, 8).map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(v);
                          pushToast({ title: `Copied ${v}`, variant: 'info' });
                        }}
                        className="font-mono-tabular text-[10px] px-2 py-1 rounded bg-[var(--fc-bg)] border border-[var(--fc-border)] text-[var(--fc-text-muted)] hover:text-[var(--fc-text)] hover:border-[#8B5CF6]/50"
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>

                {selectedDef.helpText && (
                  <p className="text-[11px] text-[var(--fc-text-muted)] leading-relaxed pt-3 border-t border-[var(--fc-border)]">
                    {selectedDef.helpText}
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => void handleTestNode()}
                  disabled={!isConnected}
                  className="w-full py-2 rounded-lg border border-[var(--fc-border-strong)] bg-[var(--fc-card)] hover:bg-[var(--fc-elevated)] text-xs font-medium disabled:opacity-45"
                >
                  {isConnected ? 'Test This Node' : 'Test Node (Backend Required)'}
                </button>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

export function WorkflowEditorPage() {
  return (
    <ReactFlowProvider>
      <EditorInner />
    </ReactFlowProvider>
  );
}
