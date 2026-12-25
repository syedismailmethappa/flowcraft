import { create } from 'zustand';
import type { BackendHealth, UserProfile, WorkflowRecord } from '../types';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: 'info' | 'success' | 'warning' | 'error';
}

interface AppState {
  theme: 'dark' | 'light';
  setTheme: (theme: 'dark' | 'light') => void;
  toggleTheme: () => void;

  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebar: () => void;
  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;

  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;

  apiOrigin: string;
  defaultApiOrigin: string;
  hasCustomApiOrigin: boolean;
  setApiOrigin: (origin: string) => void;
  resetApiOrigin: () => void;

  backendHealth: BackendHealth;
  setBackendHealth: (health: BackendHealth) => void;

  // Auth tokens live strictly in memory (never written to localStorage/sessionStorage)
  accessToken: string | null;
  refreshToken: string | null;
  user: UserProfile | null;
  previewSession: boolean;
  setSession: (access: string, refresh: string | null, user: UserProfile) => void;
  setPreviewSession: (active: boolean) => void;
  clearSession: () => void;

  // Explicitly labeled local preview drafts for offline canvas inspection
  localDrafts: WorkflowRecord[];
  saveLocalDraft: (workflow: WorkflowRecord) => void;
  deleteLocalDraft: (id: string) => void;

  recentNodeTypes: string[];
  pushRecentNodeType: (nodeType: string) => void;

  toasts: ToastItem[];
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

export function normalizeApiOrigin(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    // Strip accidental /api, /api/v1, or /api/health suffixes and trailing slashes
    let cleanPath = parsed.pathname.replace(/\/+$/, '');
    cleanPath = cleanPath.replace(/\/api(?:\/v1|\/health)?$/i, '');
    return `${parsed.origin}${cleanPath}`.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function normalizeWsOrigin(raw: string | undefined | null, fallbackApiOrigin: string): string {
  const candidate = (raw ?? '').trim();
  if (candidate) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'ws:' || parsed.protocol === 'wss:') {
        return parsed.origin;
      }
    } catch {
      // fall through to derive from API origin
    }
  }
  const normalizedApi = normalizeApiOrigin(fallbackApiOrigin) ?? 'http://127.0.0.1:8000';
  return normalizedApi.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
}

function resolveDefaultApiOrigin(): string {
  const configured = normalizeApiOrigin(import.meta.env.VITE_API_ORIGIN as string | undefined);
  if (configured) return configured;

  if (typeof window !== 'undefined') {
    const { hostname, port, origin } = window.location;
    const isLocalHost = hostname === 'localhost' || hostname === '127.0.0.1';
    const isStandardProxyPort = port === '' || port === '80' || port === '443';
    // Production builds behind Nginx (Oracle IP, custom domain, or local Docker on :80/:443)
    // automatically use same-origin routing for API, webhooks, and WebSockets.
    if (!isLocalHost || (import.meta.env.PROD && isStandardProxyPort)) {
      return origin;
    }
  }
  return 'http://127.0.0.1:8000';
}

export const DEFAULT_API_ORIGIN = resolveDefaultApiOrigin();

export const DEFAULT_WS_ORIGIN = normalizeWsOrigin(
  import.meta.env.VITE_WS_ORIGIN as string | undefined,
  DEFAULT_API_ORIGIN
);

const API_ORIGIN_KEY = 'flowcraft_api_origin_v1';
const DRAFTS_KEY = 'flowcraft_local_preview_drafts_v1';
const THEME_KEY = 'flowcraft_theme_v1';
const RECENT_NODES_KEY = 'flowcraft_recent_nodes_v1';

function loadInitialApiOrigin(): { origin: string; isCustom: boolean } {
  try {
    const saved = localStorage.getItem(API_ORIGIN_KEY);
    if (!saved) return { origin: DEFAULT_API_ORIGIN, isCustom: false };
    const normalized = normalizeApiOrigin(saved);
    if (!normalized) {
      localStorage.removeItem(API_ORIGIN_KEY);
      return { origin: DEFAULT_API_ORIGIN, isCustom: false };
    }
    if (normalized === DEFAULT_API_ORIGIN) {
      localStorage.removeItem(API_ORIGIN_KEY);
      return { origin: DEFAULT_API_ORIGIN, isCustom: false };
    }
    return { origin: normalized, isCustom: true };
  } catch {
    return { origin: DEFAULT_API_ORIGIN, isCustom: false };
  }
}

const INITIAL_API_ORIGIN = loadInitialApiOrigin();

function loadInitialTheme(): 'dark' | 'light' {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore storage errors
  }
  return 'dark';
}

function loadLocalDrafts(): WorkflowRecord[] {
  try {
    const raw = localStorage.getItem(DRAFTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistLocalDrafts(drafts: WorkflowRecord[]) {
  try {
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
  } catch {
    // ignore quota errors
  }
}

function loadRecentNodes(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_NODES_KEY);
    if (!raw) return ['manual_trigger', 'gemini_ai', 'if_else', 'set_fields', 'log_output'];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return ['manual_trigger', 'gemini_ai', 'if_else', 'set_fields', 'log_output'];
  }
}

export const useAppStore = create<AppState>((set, get) => ({
  theme: loadInitialTheme(),
  setTheme: (theme) => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
    set({ theme });
  },
  toggleTheme: () => {
    const next = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },

  sidebarCollapsed: false,
  setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  mobileNavOpen: false,
  setMobileNavOpen: (open) => set({ mobileNavOpen: open }),

  commandOpen: false,
  setCommandOpen: (open) => set({ commandOpen: open }),

  apiOrigin: INITIAL_API_ORIGIN.origin,
  defaultApiOrigin: DEFAULT_API_ORIGIN,
  hasCustomApiOrigin: INITIAL_API_ORIGIN.isCustom,
  setApiOrigin: (origin) => {
    const normalized = normalizeApiOrigin(origin) ?? DEFAULT_API_ORIGIN;
    const isCustom = normalized !== DEFAULT_API_ORIGIN;
    try {
      if (isCustom) {
        localStorage.setItem(API_ORIGIN_KEY, normalized);
      } else {
        localStorage.removeItem(API_ORIGIN_KEY);
      }
    } catch {
      // ignore storage errors
    }
    set({ apiOrigin: normalized, hasCustomApiOrigin: isCustom });
  },
  resetApiOrigin: () => {
    try {
      localStorage.removeItem(API_ORIGIN_KEY);
    } catch {
      // ignore storage errors
    }
    set({ apiOrigin: DEFAULT_API_ORIGIN, hasCustomApiOrigin: false });
  },

  backendHealth: { status: 'offline', checkedAt: 0 },
  setBackendHealth: (health) => set({ backendHealth: health }),

  accessToken: null,
  refreshToken: null,
  user: null,
  previewSession: false,
  setSession: (access, refresh, user) =>
    set({ accessToken: access, refreshToken: refresh, user, previewSession: false }),
  setPreviewSession: (active) => set({ previewSession: active }),
  clearSession: () => set({ accessToken: null, refreshToken: null, user: null, previewSession: false }),

  localDrafts: loadLocalDrafts(),
  saveLocalDraft: (workflow) => {
    const record: WorkflowRecord = {
      ...workflow,
      is_local_draft: true,
      node_count: workflow.nodes.length,
      updated_at: new Date().toISOString(),
    };
    const existing = get().localDrafts.filter((w) => w.id !== record.id);
    const next = [record, ...existing];
    persistLocalDrafts(next);
    set({ localDrafts: next });
  },
  deleteLocalDraft: (id) => {
    const next = get().localDrafts.filter((w) => w.id !== id);
    persistLocalDrafts(next);
    set({ localDrafts: next });
  },

  recentNodeTypes: loadRecentNodes(),
  pushRecentNodeType: (nodeType) => {
    const next = [nodeType, ...get().recentNodeTypes.filter((t) => t !== nodeType)].slice(0, 6);
    try {
      localStorage.setItem(RECENT_NODES_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    set({ recentNodeTypes: next });
  },

  toasts: [],
  pushToast: (toast) => {
    const id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random());
    set((s) => ({ toasts: [...s.toasts, { ...toast, id }] }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, 4500);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
