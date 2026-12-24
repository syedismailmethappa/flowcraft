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
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Download,
  GitBranch,
  Grid3X3,
  HelpCircle,
  KeyRound,
  LayoutGrid,
  Loader2,
  LogOut,
  Moon,
  Play,
  PlaySquare,
  Plug,
  Plus,
  Redo2,
  Save,
  Search,
  Settings,
  Square,
  Sun,
  Trash2,
  Undo2,
  Upload,
  User,
  Webhook,
  Workflow,
  X,
  Zap,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { BackendStatusBanner } from '../components/BackendStatusBanner';
import { BrandMark } from '../components/BrandMark';
import { NodeIcon } from '../components/NodeIcon';
import { CATEGORY_META, getNodeDefinition, NODE_LIBRARY } from '../nodes/registry';
import { authApi, credentialApi, executionApi, extractApiError, integrationApi, workflowApi } from '../services/api';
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
    position: { x: 40, y: 170 },
    data: {
      label: 'New Customer Order',
      nodeType: 'webhook_trigger',
      config: { http_method: 'POST', require_signature: false, mode: 'test' },
    },
  },
  {
    id: 'data_2',
    type: 'flowcraftNode',
    position: { x: 340, y: 170 },
    data: {
      label: 'Fetch Order Data',
      nodeType: 'set_fields',
      config: {
        fields: '{"order_id": "ORD-4821", "total": 420, "status": "urgent", "email": "ada@example.local"}',
        keep_input: true,
      },
    },
  },
  {
    id: 'http_3',
    type: 'flowcraftNode',
    position: { x: 650, y: 20 },
    data: {
      label: 'Save Order Record',
      nodeType: 'save_record',
      config: { collection: 'orders', record: '{"order_id": "{{nodes.data_2.output.order_id}}"}' },
    },
  },
  {
    id: 'ai_4',
    type: 'flowcraftNode',
    position: { x: 650, y: 170 },
    data: {
      label: 'Parse Support Intent',
      nodeType: 'gemini_ai',
      config: {
        model: '',
        prompt: 'Classify the customer order message and extract urgency, intent, and a brief summary.',
        max_tokens: 180,
      },
    },
  },
  {
    id: 'logic_5',
    type: 'flowcraftNode',
    position: { x: 650, y: 330 },
    data: {
      label: 'High Value?',
      nodeType: 'if_else',
      config: {
        left: '{{nodes.data_2.output.status}}',
        operator: 'equals',
        right: 'urgent',
      },
    },
  },
  {
    id: 'email_6',
    type: 'flowcraftNode',
    position: { x: 460, y: 490 },
    data: {
      label: 'Escalate to VIP Team',
      nodeType: 'console_email',
      config: {
        to: 'vip-team@example.local',
        subject: 'High priority order {{nodes.data_2.output.order_id}}',
        body: '{{nodes.ai_4.output.text}}',
      },
    },
  },
  {
    id: 'ai_7',
    type: 'flowcraftNode',
    position: { x: 800, y: 490 },
    data: {
      label: 'Draft Standard Reply',
      nodeType: 'text_generator',
      config: {
        model: '',
        instructions: 'Draft a polite order confirmation reply for {{nodes.data_2.output.order_id}}.',
      },
    },
  },
  {
    id: 'log_8',
    type: 'flowcraftNode',
    position: { x: 960, y: 170 },
    data: {
      label: 'Mark Fulfilled',
      nodeType: 'log_output',
      config: { label: 'order_summary', message: '{{nodes.ai_4.output.text}}' },
    },
  },
];

const STARTER_EDGES: Edge[] = [
  { id: 'e-1-2', source: 'trigger_1', target: 'data_2', type: 'smoothstep', animated: true },
  { id: 'e-2-3', source: 'data_2', target: 'http_3', type: 'smoothstep', animated: true },
  { id: 'e-2-4', source: 'data_2', target: 'ai_4', type: 'smoothstep', animated: true },
  { id: 'e-4-5', source: 'ai_4', target: 'logic_5', type: 'smoothstep', animated: true },
  { id: 'e-4-8', source: 'ai_4', target: 'log_8', type: 'smoothstep', animated: true },
  { id: 'e-5-6', source: 'logic_5', sourceHandle: 'true', target: 'email_6', label: 'Yes', type: 'smoothstep', animated: true },
  { id: 'e-5-7', source: 'logic_5', sourceHandle: 'false', target: 'ai_7', label: 'No', type: 'smoothstep', animated: true },
];

const FLOATING_CATEGORIES: Array<{
  id: 'all' | NodeCategory;
  label: string;
  color: string;
  bg: string;
  icon: typeof Zap;
}> = [
  { id: 'trigger', label: 'Triggers', color: '#F5A623', bg: 'rgba(245,166,35,0.18)', icon: Zap },
  { id: 'communication', label: 'Actions', color: '#10B981', bg: 'rgba(16,185,129,0.18)', icon: Play },
  { id: 'logic', label: 'Logic', color: '#FFB3C7', bg: 'rgba(255,179,199,0.18)', icon: GitBranch },
  { id: 'ai', label: 'Gemini AI', color: '#EA4B71', bg: 'rgba(234,75,113,0.2)', icon: Workflow },
  { id: 'data', label: 'Data & HTTP', color: '#F5A623', bg: 'rgba(245,166,35,0.18)', icon: Grid3X3 },
];

function EditorInner() {
  const { id } = useParams();
  const navigate = useNavigate();
  const reactFlow = useReactFlow();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const health = useAppStore((s) => s.backendHealth);
  const accessToken = useAppStore((s) => s.accessToken);
  const refreshToken = useAppStore((s) => s.refreshToken);
  const user = useAppStore((s) => s.user);
  const clearSession = useAppStore((s) => s.clearSession);
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const setCommandOpen = useAppStore((s) => s.setCommandOpen);
  const localDrafts = useAppStore((s) => s.localDrafts);
  const saveLocalDraft = useAppStore((s) => s.saveLocalDraft);
  const pushRecentNodeType = useAppStore((s) => s.pushRecentNodeType);
  const pushToast = useAppStore((s) => s.pushToast);

  const runInFlightRef = useRef(false);
  const isConnected = (health.status === 'ok' || health.status === 'degraded') && Boolean(accessToken);
  const isNew = !id || id === 'new';

  const [workflowId, setWorkflowId] = useState<string>(isNew ? `local-${Date.now()}` : id!);
  const [name, setName] = useState('Order Processing & Support');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive' | 'archived'>('active');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [activeExecution, setActiveExecution] = useState<WorkflowExecutionRecord | null>(null);
  const [nodeTestOutput, setNodeTestOutput] = useState<Record<string, unknown> | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  const [nodes, setNodes, onNodesChange] = useNodesState<FlowCraftCanvasNode>(STARTER_NODES);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(STARTER_EDGES);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>('ai_4');
  const [nodeMenuOpen, setNodeMenuOpen] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 768
  );
  const [activeCategory, setActiveCategory] = useState<NodeCategory | 'data_http' | null>(null);
  const [rightOpen, setRightOpen] = useState<boolean>(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 768
  );
  const [statusExpanded, setStatusExpanded] = useState(true);
  const [bottomOpen, setBottomOpen] = useState(false);
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [libSearch, setLibSearch] = useState('');
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [clipboardNode, setClipboardNode] = useState<FlowCraftCanvasNode | null>(null);

  // Undo / redo history stacks
  const [past, setPast] = useState<Array<{ nodes: FlowCraftCanvasNode[]; edges: Edge[] }>>([]);
  const [future, setFuture] = useState<Array<{ nodes: FlowCraftCanvasNode[]; edges: Edge[] }>>([]);

  // Close floating node menu automatically on mobile initial load so canvas stays clear
  useEffect(() => {
    if (window.innerWidth < 768) {
      setNodeMenuOpen(false);
      setRightOpen(false);
    }
  }, []);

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
      setName('Order Processing & Support');
      setDescription('');
      setStatus('active');
      setNodes(STARTER_NODES);
      setEdges(STARTER_EDGES);
      setSelectedNodeId('ai_4');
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
            label:
              connection.sourceHandle === 'true'
                ? 'Yes'
                : connection.sourceHandle === 'false'
                  ? 'No'
                  : connection.sourceHandle && connection.sourceHandle !== 'default'
                    ? connection.sourceHandle
                    : undefined,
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
      const position = pos ?? { x: 280 + (nodes.length % 5) * 60, y: 140 + (nodes.length % 4) * 55 };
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
      setActiveCategory(null);
      if (window.innerWidth < 768) setNodeMenuOpen(false);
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
          title: 'Saved locally',
          description: 'Stored in browser. Connect Django to persist remotely.',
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

  // Autosave debounce for already-saved workflows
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

  // Poll active executions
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
        pushToast({ title: 'Execution queued', description: 'Tracking live progress...', variant: 'info' });
      } else {
        pushToast({
          title: `Execution ${execution.status}`,
          description: execution.error_summary ?? `Completed in ${execution.duration_ms ?? 0} ms`,
          variant: execution.status === 'completed' ? 'success' : execution.status === 'cancelled' ? 'info' : 'error',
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

  const handleLogout = async () => {
    setProfileOpen(false);
    try {
      if (health.status === 'ok' && refreshToken) {
        await authApi.logout(refreshToken);
      }
    } catch {
      // ignore logout error
    }
    clearSession();
    pushToast({ title: 'Signed out', variant: 'info' });
    navigate('/');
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

  const flyoutNodes = useMemo(() => {
    const q = libSearch.trim().toLowerCase();
    if (q) {
      return NODE_LIBRARY.filter(
        (n) => n.name.toLowerCase().includes(q) || n.description.toLowerCase().includes(q)
      );
    }
    if (!activeCategory) return [];
    if (activeCategory === 'data_http') {
      return NODE_LIBRARY.filter((n) => ['data', 'http', 'utility'].includes(n.category));
    }
    return NODE_LIBRARY.filter((n) => n.category === activeCategory);
  }, [activeCategory, libSearch]);

  const upstreamSuggestions = useMemo(
    () =>
      suggestVariables(
        nodes
          .filter((n) => n.id !== selectedNodeId)
          .map((n) => ({ id: n.id, label: n.data.label }))
      ),
    [nodes, selectedNodeId]
  );

  const selectedNodeAccent = useMemo(() => {
    if (!selectedDef) return '#EA4B71';
    const map: Record<NodeCategory, string> = {
      trigger: '#F5A623',
      ai: '#EA4B71',
      logic: '#FFB3C7',
      data: '#FFB3C7',
      communication: '#10B981',
      http: '#10B981',
      utility: '#10B981',
    };
    return map[selectedDef.category] ?? selectedDef.color;
  }, [selectedDef]);

  const userInitials = useMemo(() => {
    if (!user) return 'X8';
    const src = (user.full_name || user.email || 'X8').trim();
    const parts = src.split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return src.slice(0, 2).toUpperCase();
  }, [user]);

  const selectedNodeExecution = useMemo(() => {
    if (!activeExecution || !selectedNodeId) return null;
    return activeExecution.node_executions?.find((r) => r.node_id === selectedNodeId) ?? null;
  }, [activeExecution, selectedNodeId]);

  const displayOutputText = useMemo(() => {
    if (selectedNodeExecution?.output_data) {
      return JSON.stringify(selectedNodeExecution.output_data, null, 2);
    }
    if (nodeTestOutput) {
      return JSON.stringify(nodeTestOutput, null, 2);
    }
    if (!selectedNode) return '';
    return 'Connect backend and run or test this node to inspect live JSON output.';
  }, [selectedNodeExecution, nodeTestOutput, selectedNode]);

  return (
    <div className="h-[100dvh] w-full max-w-full flex flex-col bg-[#0B0D12] text-slate-100 overflow-hidden dark:bg-[#0B0D12]">
      <BackendStatusBanner compact={false} />

      {/* Top Studio Header — Exact match to reference screenshot */}
      <header className="h-14 px-3 sm:px-5 border-b border-white/[0.08] bg-[#11141B]/95 backdrop-blur-xl flex items-center justify-between gap-3 shrink-0 z-30">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <Link to="/app" className="flex items-center gap-2 shrink-0 whitespace-nowrap">
            <BrandMark className="w-6 h-6" />
            <span className="text-sm font-semibold tracking-tight text-white hidden sm:inline">
              X8N AI
            </span>
          </Link>
          <span className="hidden sm:inline text-white/15">|</span>
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs text-slate-400 hidden md:inline shrink-0">Workflow:</span>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setDirty(true);
              }}
              aria-label="Workflow name"
              className="bg-transparent text-xs sm:text-[13px] font-medium text-slate-100 px-1.5 py-1 rounded-md hover:bg-white/[0.05] focus:bg-[#090B10] focus:outline-none border border-transparent focus:border-[#EA4B71] flex-1 min-w-[76px] max-w-[140px] sm:max-w-[215px] sm:w-[215px] truncate"
            />
            <button
              type="button"
              onClick={() => {
                setStatus((s) => (s === 'active' ? 'inactive' : 'active'));
                setDirty(true);
              }}
              className={`text-[11px] font-medium whitespace-nowrap shrink-0 px-1.5 py-0.5 rounded transition-colors ${
                status === 'active'
                  ? 'text-emerald-400 hover:bg-emerald-500/10'
                  : 'text-slate-400 hover:bg-white/[0.06]'
              }`}
              title="Toggle Active / Inactive status"
            >
              ({status === 'active' ? 'Active' : 'Inactive'})
            </button>
            {dirty && (
              <span className="hidden lg:inline text-[10px] text-amber-400 whitespace-nowrap">
                · Unsaved
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImport(f);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] text-xs font-medium text-slate-200 transition-colors whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving' : 'Save'}</span>
          </button>

          {running ? (
            <button
              type="button"
              onClick={() => void handleStop()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleRun()}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                isConnected
                  ? 'bg-[#EA4B71] hover:bg-[#D63B61] text-white shadow-[0_0_20px_-4px_rgba(234,75,113,0.72)]'
                  : 'border border-white/12 bg-white/[0.04] hover:bg-white/[0.09] text-slate-200'
              }`}
              title={isConnected ? 'Run workflow via Django backend' : 'Connect Django backend to run'}
            >
              <Play className="w-3.5 h-3.5" />
              <span className="hidden xs:inline">{isConnected ? 'Run' : 'Run'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="hidden sm:flex p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
            title="Search & commands (⌘K)"
            aria-label="Search commands"
          >
            <Search className="w-4 h-4" />
          </button>

          <Link
            to="/app/overview"
            className="hidden sm:flex p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
            title="Analytics Overview"
            aria-label="Analytics Overview"
          >
            <BarChart3 className="w-4 h-4" />
          </Link>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setNotifOpen((v) => !v);
                setProfileOpen(false);
              }}
              className="relative p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {activeExecution?.status === 'failed' && (
                <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-rose-500" />
              )}
            </button>
            {notifOpen && (
              <div className="absolute right-0 mt-2 w-72 rounded-xl border border-white/12 bg-[#141821]/95 backdrop-blur-xl shadow-2xl p-4 z-50 text-xs">
                <p className="font-semibold text-white">Notifications</p>
                <p className="text-slate-400 mt-2 leading-relaxed">
                  {activeExecution
                    ? `Latest execution ${activeExecution.status} (${activeExecution.duration_ms ?? 0} ms).`
                    : isConnected
                      ? 'No unread notifications in your workspace.'
                      : 'Connect the Django backend for live execution alerts.'}
                </p>
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setProfileOpen((v) => !v);
                setNotifOpen(false);
              }}
              className="flex items-center gap-1.5 pl-1 pr-1.5 py-1 rounded-full hover:bg-white/[0.06] transition-colors"
              aria-label="Account and workspace menu"
            >
              <span className="w-7 h-7 rounded-full bg-gradient-to-br from-slate-600 to-slate-800 border border-white/20 flex items-center justify-center text-[11px] font-semibold text-white">
                {userInitials}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
            </button>

            {profileOpen && (
              <div className="absolute right-0 mt-2 w-60 rounded-xl border border-white/12 bg-[#141821]/96 backdrop-blur-xl shadow-2xl p-1.5 z-50 text-xs">
                <div className="px-3 py-2 border-b border-white/[0.08] mb-1">
                  <p className="font-semibold text-white truncate">
                    {user ? user.full_name || 'X8N Member' : 'Local Studio Preview'}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {user ? user.email : 'Django offline'}
                  </p>
                </div>

                {[
                  { to: '/app/overview', label: 'Analytics Overview', icon: BarChart3 },
                  { to: '/app/workflows', label: 'All Workflows', icon: Workflow },
                  { to: '/app/templates', label: 'Templates', icon: LayoutGrid },
                  { to: '/app/executions', label: 'Execution Logs', icon: PlaySquare },
                  { to: '/app/integrations', label: 'Integrations', icon: Plug },
                  { to: '/app/credentials', label: 'Credentials Vault', icon: KeyRound },
                  { to: '/app/webhooks', label: 'Webhooks', icon: Webhook },
                  { to: '/app/schedules', label: 'Schedules', icon: CalendarClock },
                  { to: '/app/activity', label: 'Activity Audit', icon: Activity },
                  { to: '/app/settings', label: 'Settings', icon: Settings },
                  { to: '/app/docs', label: 'Documentation', icon: BookOpen },
                ].map(({ to, label, icon: Icon }) => (
                  <Link
                    key={to}
                    to={to}
                    onClick={() => setProfileOpen(false)}
                    className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.07]"
                  >
                    <Icon className="w-3.5 h-3.5 text-slate-400" />
                    <span>{label}</span>
                  </Link>
                ))}

                <div className="my-1 border-t border-white/[0.08]" />

                <div className="flex items-center gap-1 px-1">
                  <button
                    type="button"
                    onClick={() => {
                      fileRef.current?.click();
                      setProfileOpen(false);
                    }}
                    className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-slate-300 hover:bg-white/[0.07]"
                  >
                    <Upload className="w-3 h-3" /> Import
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleExport();
                      setProfileOpen(false);
                    }}
                    className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg text-slate-300 hover:bg-white/[0.07]"
                  >
                    <Download className="w-3 h-3" /> Export
                  </button>
                </div>

                <button
                  type="button"
                  onClick={toggleTheme}
                  className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.07]"
                >
                  {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-slate-400" /> : <Moon className="w-3.5 h-3.5 text-slate-400" />}
                  <span>Switch to {theme === 'dark' ? 'Light' : 'Dark'}</span>
                </button>

                {user ? (
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-rose-400 hover:bg-rose-500/10"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                ) : (
                  <Link
                    to="/auth/sign-in"
                    onClick={() => setProfileOpen(false)}
                    className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-[#FFB3C7] hover:bg-[#EA4B71]/15"
                  >
                    <User className="w-3.5 h-3.5" />
                    <span>Sign In</span>
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Studio Body: Slim Left Rail + Full Canvas + Floating Right Properties */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Slim Far-Left Icon Rail matching screenshot */}
        <aside className="hidden md:flex w-12 border-r border-white/[0.06] bg-[#0E1117] flex-col items-center justify-between py-3 shrink-0 z-20">
          <div className="flex flex-col items-center gap-1.5">
            <Link
              to="/app/overview"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors"
              title="Analytics Overview"
            >
              <BarChart3 className="w-4 h-4" />
            </Link>
            <Link
              to="/app/workflows"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors"
              title="All Workflows"
            >
              <Workflow className="w-4 h-4" />
            </Link>
            <Link
              to="/app/templates"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors"
              title="Templates"
            >
              <LayoutGrid className="w-4 h-4" />
            </Link>
            <Link
              to="/app/executions"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors"
              title="Executions"
            >
              <PlaySquare className="w-4 h-4" />
            </Link>
            <Link
              to="/app/credentials"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors"
              title="Credentials Vault"
            >
              <KeyRound className="w-4 h-4" />
            </Link>
          </div>

          <div className="flex flex-col items-center gap-1.5">
            <Link
              to="/app/docs"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-white hover:bg-white/[0.08] transition-colors"
              title="Documentation"
            >
              <BookOpen className="w-4 h-4" />
            </Link>
            <button
              type="button"
              onClick={() => setSnapToGrid((v) => !v)}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                snapToGrid ? 'text-[#FFB3C7] bg-[#EA4B71]/18' : 'text-slate-500 hover:text-white hover:bg-white/[0.08]'
              }`}
              title="Toggle snap to grid"
            >
              <Grid3X3 className="w-4 h-4" />
            </button>
            <Link
              to="/app/settings"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-white hover:bg-white/[0.08] transition-colors"
              title="Settings"
            >
              <Settings className="w-4 h-4" />
            </Link>
            <Link
              to="/app/docs"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-white hover:bg-white/[0.08] transition-colors"
              title="Help"
            >
              <HelpCircle className="w-4 h-4" />
            </Link>
          </div>
        </aside>

        {/* Center Full-Bleed Architectural Canvas */}
        <div className="flex-1 flex flex-col min-w-0 relative">
          {/* Floating + New Node Toolbar & Glass Popover Menu (Matches Screenshot!) */}
          <div className="absolute top-4 left-4 z-20 flex flex-col gap-2.5 max-w-[calc(100vw-2rem)]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setNodeMenuOpen((v) => !v);
                  if (nodeMenuOpen) setActiveCategory(null);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#EA4B71] hover:bg-[#D63B61] text-white text-xs font-semibold shadow-[0_0_24px_-4px_rgba(234,75,113,0.72)] transition-all whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Node</span>
              </button>

              <div className="flex items-center rounded-lg border border-white/10 bg-[#141821]/90 backdrop-blur-md overflow-hidden shadow-lg">
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={past.length === 0}
                  className="p-2 text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 border-r border-white/10 transition-colors"
                  title="Undo (Ctrl+Z)"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={future.length === 0}
                  className="p-2 text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 transition-colors"
                  title="Redo (Ctrl+Shift+Z)"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Floating Translucent Glass Category Menu */}
            {nodeMenuOpen && (
              <div className="flex items-start gap-2">
                <div className="w-[172px] rounded-2xl border border-white/12 bg-[#141720]/90 backdrop-blur-2xl shadow-[0_24px_60px_-14px_rgba(0,0,0,0.85)] p-1.5 space-y-1">
                  <div className="px-1.5 pb-1">
                    <div className="relative">
                      <Search className="w-3 h-3 text-slate-500 absolute left-2 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={libSearch}
                        onChange={(e) => setLibSearch(e.target.value)}
                        placeholder="Find node..."
                        className="w-full pl-6 pr-2 py-1 rounded-md bg-[#090B10] border border-white/[0.08] text-[11px] text-white placeholder:text-slate-500 focus:outline-none focus:border-[#EA4B71]"
                      />
                    </div>
                  </div>

                  {FLOATING_CATEGORIES.map((cat) => {
                    const Icon = cat.icon;
                    const mappedCat = cat.id === 'data' ? 'data_http' : (cat.id as NodeCategory);
                    const isActive = activeCategory === mappedCat && !libSearch;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setLibSearch('');
                          setActiveCategory(isActive ? null : mappedCat);
                        }}
                        className={`w-full flex items-center justify-between gap-2 px-2 py-2 rounded-xl text-xs transition-colors ${
                          isActive
                            ? 'bg-white/[0.1] text-white'
                            : 'text-slate-200 hover:bg-white/[0.06]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                            style={{ backgroundColor: cat.bg, color: cat.color }}
                          >
                            <Icon className="w-3.5 h-3.5" />
                          </span>
                          <span className="font-medium truncate">{cat.label}</span>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      </button>
                    );
                  })}
                </div>

                {/* Flyout sub-menu listing real draggable/clickable X8N nodes */}
                {(activeCategory || libSearch.trim()) && (
                  <div className="w-[230px] max-h-[380px] overflow-y-auto rounded-2xl border border-white/12 bg-[#141720]/94 backdrop-blur-2xl shadow-[0_24px_60px_-14px_rgba(0,0,0,0.85)] p-1.5 space-y-0.5">
                    {flyoutNodes.length === 0 ? (
                      <p className="text-[11px] text-slate-500 px-2.5 py-3">No matching nodes.</p>
                    ) : (
                      flyoutNodes.map((item) => (
                        <button
                          key={item.type}
                          type="button"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData('application/flowcraft-node', item.type);
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onClick={() => addNodeByType(item.type)}
                          className="w-full text-left flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-white/[0.08] transition-colors cursor-grab active:cursor-grabbing"
                        >
                          <span
                            className="w-6 h-6 rounded-md flex items-center justify-center shrink-0"
                            style={{ backgroundColor: `${item.color}22`, color: item.color }}
                          >
                            <NodeIcon name={item.icon} className="w-3.5 h-3.5" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-white truncate">{item.name}</p>
                            <p className="text-[10px] text-slate-400 truncate">
                              {CATEGORY_META[item.category].label}
                            </p>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div
            ref={wrapperRef}
            className="flex-1 min-h-0 fc-canvas-grid"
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
              onPaneClick={() => {
                setSelectedNodeId(null);
                setActiveCategory(null);
              }}
              snapToGrid={snapToGrid}
              snapGrid={[16, 16]}
              zoomOnPinch={false}
              zoomOnDoubleClick={false}
              fitView
              fitViewOptions={{ padding: 0.22 }}
              deleteKeyCode={['Backspace', 'Delete']}
            >
              <Background variant={BackgroundVariant.Lines} gap={32} size={1} color="rgba(148, 163, 184, 0.055)" />
              <Controls position="bottom-right" />
              <MiniMap
                position="bottom-left"
                className="hidden lg:block"
                nodeColor={(n) => {
                  const t = String((n.data as Record<string, unknown>)?.nodeType ?? '');
                  const cat = getNodeDefinition(t).category;
                  if (cat === 'trigger') return '#F5A623';
                  if (cat === 'ai') return '#EA4B71';
                  if (cat === 'logic' || cat === 'data') return '#FFB3C7';
                  return '#10B981';
                }}
                maskColor="rgba(8, 9, 15, 0.78)"
              />
            </ReactFlow>
          </div>

          {/* Bottom Execution / Validation Drawer */}
          <div className="border-t border-white/[0.07] bg-[#0F1219]/95 shrink-0 z-10">
            <button
              type="button"
              onClick={() => setBottomOpen((v) => !v)}
              className="w-full h-9 px-4 flex items-center justify-between text-[11px] text-slate-400 hover:text-white transition-colors"
            >
              <span className="flex items-center gap-2.5 truncate">
                <span className="font-semibold text-slate-200">Execution &amp; Logs</span>
                <span className="font-mono-tabular">
                  {validation.valid ? 'DAG valid' : `${validation.errors.length} error(s)`}
                </span>
                {activeExecution && (
                  <span className="font-mono-tabular text-emerald-400">
                    · {activeExecution.status} ({activeExecution.duration_ms ?? 0} ms)
                  </span>
                )}
              </span>
              {bottomOpen ? <ChevronDown className="w-3.5 h-3.5 shrink-0" /> : <ChevronUp className="w-3.5 h-3.5 shrink-0" />}
            </button>

            {bottomOpen && (
              <div className="h-[200px] overflow-y-auto px-4 pb-4 pt-2 border-t border-white/[0.06] grid md:grid-cols-2 gap-4 text-xs">
                <div className="space-y-2">
                  <p className="font-semibold text-white">Graph Checks</p>
                  {validation.errors.length === 0 ? (
                    <p className="text-emerald-400">
                      Valid DAG · Order: <span className="font-mono-tabular text-slate-300">{validation.executionOrder.join(' → ')}</span>
                    </p>
                  ) : (
                    <ul className="space-y-1 text-rose-400">
                      {validation.errors.map((err) => (
                        <li key={err}>• {err}</li>
                      ))}
                    </ul>
                  )}
                  {validation.warnings.map((w) => (
                    <p key={w} className="text-amber-400">• {w}</p>
                  ))}
                  {!isConnected && (
                    <p className="text-slate-400 pt-1">
                      Connect the Django backend to run workflows and stream real execution output.
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="font-semibold text-white">Output &amp; Logs (JSON)</p>
                  {runError && (
                    <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 font-mono-tabular text-[11px]">
                      {runError}
                    </div>
                  )}
                  {running ? (
                    <div className="flex items-center gap-2 text-slate-300">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#EA4B71]" /> Executing in Django...
                    </div>
                  ) : activeExecution ? (
                    <pre className="p-3 rounded-lg bg-[#090B10] border border-white/[0.08] font-mono-tabular text-[11px] text-slate-300 overflow-x-auto max-h-[140px]">
                      {JSON.stringify(activeExecution, null, 2)}
                    </pre>
                  ) : nodeTestOutput ? (
                    <pre className="p-3 rounded-lg bg-[#090B10] border border-white/[0.08] font-mono-tabular text-[11px] text-slate-300 overflow-x-auto max-h-[140px]">
                      {JSON.stringify(nodeTestOutput, null, 2)}
                    </pre>
                  ) : !runError ? (
                    <p className="text-slate-500">Run the workflow or test a node to inspect real output.</p>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Floating Glass Properties Panel — Mirrors Screenshot */}
        {rightOpen && (
          <aside className="w-[300px] max-w-[88vw] border-l border-white/[0.08] bg-[#12151E]/95 backdrop-blur-2xl flex flex-col shrink-0 z-20 absolute md:static inset-y-0 right-0 shadow-2xl">
            <div className="h-12 px-4 border-b border-white/[0.07] flex items-center justify-between shrink-0">
              <span className="text-xs font-semibold text-white tracking-tight">Properties</span>
              <button
                type="button"
                onClick={() => setRightOpen(false)}
                className="p-1 rounded-md text-slate-500 hover:text-white hover:bg-white/[0.08]"
                aria-label="Close Properties panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!selectedNode || !selectedDef ? (
              <div className="p-6 text-xs text-slate-400 leading-relaxed">
                Select any node on the canvas to configure its parameters, model ID, credentials, and inspect live execution output.
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {/* Glowing Selected Node Header Card */}
                <div
                  className="rounded-xl p-3 flex items-center justify-between gap-2.5 border"
                  style={{
                    background: `linear-gradient(135deg, ${selectedNodeAccent}24, rgba(16, 19, 27, 0.94))`,
                    borderColor: `${selectedNodeAccent}66`,
                    boxShadow: `0 0 24px -10px ${selectedNodeAccent}80`,
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: `${selectedNodeAccent}2E`,
                        color: selectedNodeAccent,
                        boxShadow: `inset 0 0 0 1px ${selectedNodeAccent}55`,
                      }}
                    >
                      <NodeIcon name={selectedDef.icon} className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p
                        className="text-[9.5px] font-bold tracking-wider uppercase truncate"
                        style={{ color: selectedNodeAccent }}
                      >
                        {CATEGORY_META[selectedDef.category].label}
                      </p>
                      <p className="text-xs font-semibold text-white truncate">
                        {selectedNode.data.label || selectedDef.name}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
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
                      className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.08]"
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
                      className="p-1.5 rounded-md text-rose-400 hover:bg-rose-500/15"
                      title="Delete node"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Parameters Header with Timing Badge */}
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] font-semibold text-slate-200">Parameters</span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono-tabular text-emerald-400">
                    <Clock className="w-3 h-3" />
                    {selectedNode.data.executionDurationMs !== undefined
                      ? `${(selectedNode.data.executionDurationMs / 1000).toFixed(2)}s`
                      : 'ready'}
                  </span>
                </div>

                {/* Label Input */}
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-400">Node Label</label>
                  <input
                    value={selectedNode.data.label}
                    onChange={(e) => updateSelectedNodeData({ label: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-[#090B10] border border-white/[0.09] text-xs text-white focus:outline-none focus:border-[#EA4B71]"
                  />
                </div>

                {/* Dynamic Parameter Fields */}
                <div className="space-y-3">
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
                        if (envAvail.configured && envAvail.canUseEnv) return 'Use default environment credentials';
                        if (envAvail.configured && !envAvail.canUseEnv) return 'Select credential (env restricted)...';
                        return 'Select credential (missing in .env)...';
                      }
                      return 'Select credential...';
                    })();

                    return (
                      <div key={param.key} className="space-y-1">
                        <label className="block text-[11px] font-medium text-slate-400">
                          {param.label}
                          {isConditionallyRequired && <span className="text-rose-400 ml-0.5">*</span>}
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
                                className="w-full px-2.5 py-2 rounded-lg bg-[#090B10] border border-white/[0.09] text-xs text-white focus:outline-none focus:border-[#EA4B71]"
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
                                <p className="text-[10px] text-rose-400">{modelValidationError}</p>
                              )}
                            </div>
                          );
                        })() : param.type === 'boolean' ? (
                          <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(value)}
                              onChange={(e) => updateSelectedConfig(param.key, e.target.checked)}
                              className="accent-[#EA4B71]"
                            />
                            <span>Enabled</span>
                          </label>
                        ) : param.type === 'credential' ? (
                          <div className="space-y-1">
                            <select
                              value={String(value)}
                              onChange={(e) => updateSelectedConfig(param.key, e.target.value)}
                              className="w-full px-2.5 py-2 rounded-lg bg-[#090B10] border border-white/[0.09] text-xs text-white focus:outline-none focus:border-[#EA4B71]"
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
                                <p className="text-[10px] text-emerald-400">Using backend .env credentials by default.</p>
                              ) : (
                                <p className="text-[10px] text-amber-400">Select or add a credential in the vault.</p>
                              )
                            )}
                          </div>
                        ) : param.type === 'textarea' || param.type === 'json' || param.type === 'expression' ? (
                          <textarea
                            rows={param.type === 'json' ? 3 : 3}
                            value={typeof value === 'string' ? value : JSON.stringify(value, null, 2)}
                            onChange={(e) => updateSelectedConfig(param.key, e.target.value)}
                            placeholder={param.placeholder}
                            className="w-full px-2.5 py-2 rounded-lg bg-[#090B10] border border-white/[0.09] text-xs text-slate-200 font-mono-tabular leading-relaxed focus:outline-none focus:border-[#EA4B71]"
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
                            className="w-full px-2.5 py-2 rounded-lg bg-[#090B10] border border-white/[0.09] text-xs text-white focus:outline-none focus:border-[#EA4B71]"
                          />
                        )}

                        {exprCheck && !exprCheck.valid && (
                          <p className="text-[10px] text-rose-400">{exprCheck.errors.join(' ')}</p>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Output Preview Box matching Screenshot */}
                <div className="space-y-1.5 pt-2 border-t border-white/[0.07]">
                  <p className="text-[11px] font-medium text-slate-400">Output</p>
                  <pre className="w-full p-2.5 rounded-lg bg-[#090B10] border border-white/[0.08] font-mono-tabular text-[10.5px] text-slate-300 leading-relaxed whitespace-pre-wrap break-words max-h-[110px] overflow-y-auto">
                    {displayOutputText}
                  </pre>
                </div>

                {/* Safe Variable Chips */}
                {upstreamSuggestions.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-[10.5px] font-medium text-slate-500">Insert Variable</p>
                    <div className="flex flex-wrap gap-1.5">
                      {upstreamSuggestions.slice(0, 5).map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(v);
                            pushToast({ title: `Copied ${v}`, variant: 'info' });
                          }}
                          className="font-mono-tabular text-[10px] px-2 py-0.5 rounded bg-[#090B10] border border-white/[0.08] text-slate-400 hover:text-white hover:border-[#EA4B71]/50 transition-colors"
                        >
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Collapsible Status Section matching Screenshot */}
                <div className="pt-2 border-t border-white/[0.07] space-y-2">
                  <button
                    type="button"
                    onClick={() => setStatusExpanded((v) => !v)}
                    className="w-full flex items-center justify-between text-[11px] font-medium"
                  >
                    <span className="inline-flex items-center gap-2 text-emerald-400">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          selectedNode.data.executionStatus === 'failed'
                            ? 'bg-rose-400'
                            : selectedNode.data.executionStatus === 'running'
                              ? 'bg-blue-400 animate-pulse'
                              : 'bg-emerald-400'
                        }`}
                      />
                      <span className="capitalize">
                        {selectedNode.data.executionStatus ?? 'status'}
                      </span>
                    </span>
                    {statusExpanded ? (
                      <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                    )}
                  </button>

                  {statusExpanded && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-mono-tabular text-slate-400">
                        <Clock className="w-3 h-3" />
                        <span>
                          {selectedNode.data.executionDurationMs !== undefined
                            ? `${(selectedNode.data.executionDurationMs / 1000).toFixed(2)}s`
                            : 'Awaiting run'}
                        </span>
                      </div>
                      <div className="h-1 rounded-full bg-white/[0.08] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{
                            width:
                              selectedNode.data.executionStatus === 'completed'
                                ? '100%'
                                : selectedNode.data.executionStatus === 'running'
                                  ? '62%'
                                  : selectedNode.data.executionStatus === 'failed'
                                    ? '100%'
                                    : '24%',
                            background:
                              selectedNode.data.executionStatus === 'failed'
                                ? '#EF4444'
                                : `linear-gradient(90deg, ${selectedNodeAccent}, #34D399)`,
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void handleTestNode()}
                  disabled={!isConnected}
                  className="w-full py-2 rounded-lg border border-white/12 bg-white/[0.04] hover:bg-white/[0.09] text-xs font-medium text-slate-100 transition-colors disabled:opacity-45"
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
