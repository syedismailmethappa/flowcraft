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
  setApiOrigin: (origin: string) => void;

  backendHealth: BackendHealth;
  setBackendHealth: (health: BackendHealth) => void;

  // Auth tokens live strictly in memory (never written to localStorage/sessionStorage)
  accessToken: string | null;
  refreshToken: string | null;
  user: UserProfile | null;
  setSession: (access: string, refresh: string | null, user: UserProfile) => void;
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

const DEFAULT_API_ORIGIN =
  (import.meta.env.VITE_API_ORIGIN as string | undefined) || 'http://127.0.0.1:8000';

const DRAFTS_KEY = 'flowcraft_local_preview_drafts_v1';
const THEME_KEY = 'flowcraft_theme_v1';
const RECENT_NODES_KEY = 'flowcraft_recent_nodes_v1';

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

  apiOrigin: DEFAULT_API_ORIGIN,
  setApiOrigin: (origin) => set({ apiOrigin: origin.replace(/\/+$/, '') }),

  backendHealth: { status: 'offline', checkedAt: 0 },
  setBackendHealth: (health) => set({ backendHealth: health }),

  accessToken: null,
  refreshToken: null,
  user: null,
  setSession: (access, refresh, user) =>
    set({ accessToken: access, refreshToken: refresh, user }),
  clearSession: () => set({ accessToken: null, refreshToken: null, user: null }),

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
