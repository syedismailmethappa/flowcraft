import axios, { AxiosError, AxiosHeaders } from 'axios';
import { normalizeApiOrigin, useAppStore } from '../stores/appStore';
import type {
  ActivityLogRecord,
  BackendHealth,
  CredentialRecord,
  DashboardStats,
  IntegrationStatusRecord,
  IntegrationTestResult,
  NotificationRecord,
  ScheduleRecord,
  SystemDiagnosticsRecord,
  UserProfile,
  WebhookEndpointRecord,
  WebhookEventRecord,
  WorkflowExecutionRecord,
  WorkflowGraphNode,
  WorkflowRecord,
  WorkflowTemplateRecord,
} from '../types';
import { normalizeWorkflowNodesGeminiModels } from '../utils/geminiModels';

export const EXECUTION_TIMEOUT_MS = 125000;
const HEALTH_TIMEOUT_MS = 6000;

const AUTH_NO_REFRESH_PATHS = [
  '/api/v1/auth/login/',
  '/api/v1/auth/register/',
  '/api/v1/auth/token/refresh/',
  '/api/v1/auth/password-reset/',
  '/api/v1/auth/password-reset/confirm/',
  '/api/v1/auth/verify-email/',
];

export const apiClient = axios.create({
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

apiClient.interceptors.request.use((config) => {
  const { apiOrigin, defaultApiOrigin, accessToken } = useAppStore.getState();
  const baseOrigin = normalizeApiOrigin(apiOrigin) ?? defaultApiOrigin;
  config.baseURL = baseOrigin;

  // Guard against accidental duplicate /api or /api/v1 prefixes
  if (typeof config.url === 'string') {
    config.url = config.url
      .replace(/^\/+api\/v1\/api\/v1\//i, '/api/v1/')
      .replace(/^\/+api\/api\//i, '/api/');
  }

  if (accessToken) {
    const headers = AxiosHeaders.from(config.headers);
    headers.set('Authorization', `Bearer ${accessToken}`);
    config.headers = headers;
  }
  return config;
});

// Single-flight refresh promise prevents concurrent 401 responses from racing
// against SimpleJWT ROTATE_REFRESH_TOKENS + BLACKLIST_AFTER_ROTATION.
let inflightRefresh: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (inflightRefresh) {
    return inflightRefresh;
  }
  inflightRefresh = (async () => {
    const { refreshToken, apiOrigin, defaultApiOrigin, user, setSession, clearSession } =
      useAppStore.getState();
    if (!refreshToken || !user) {
      return null;
    }
    const baseOrigin = normalizeApiOrigin(apiOrigin) ?? defaultApiOrigin;
    try {
      const res = await axios.post(
        `${baseOrigin}/api/v1/auth/token/refresh/`,
        { refresh: refreshToken },
        { timeout: 10000 }
      );
      const nextAccess = typeof res.data?.access === 'string' ? res.data.access : '';
      if (!nextAccess) {
        clearSession();
        return null;
      }
      const nextRefresh =
        typeof res.data?.refresh === 'string' ? res.data.refresh : refreshToken;
      setSession(nextAccess, nextRefresh, user);
      return nextAccess;
    } catch (refreshErr) {
      // Only clear session if the backend explicitly rejected the refresh token (401/403).
      if (axios.isAxiosError(refreshErr) && refreshErr.response && [401, 403].includes(refreshErr.response.status)) {
        clearSession();
      }
      return null;
    } finally {
      inflightRefresh = null;
    }
  })();
  return inflightRefresh;
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as (typeof error.config & { _retry?: boolean }) | undefined;
    const reqUrl = originalRequest?.url ?? '';
    const isAuthBypassPath = AUTH_NO_REFRESH_PATHS.some((path) => reqUrl.includes(path));

    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !isAuthBypassPath
    ) {
      originalRequest._retry = true;
      const nextAccess = await refreshAccessToken();
      if (nextAccess) {
        const headers = AxiosHeaders.from(originalRequest.headers);
        headers.set('Authorization', `Bearer ${nextAccess}`);
        originalRequest.headers = headers;
        return apiClient.request(originalRequest);
      }
    }
    return Promise.reject(error);
  }
);

function formatDrfErrors(errors: unknown): string {
  if (!errors) return '';
  if (typeof errors === 'string') return errors;
  if (Array.isArray(errors)) {
    return errors.map((item) => (typeof item === 'string' ? item : JSON.stringify(item))).join(' ');
  }
  if (typeof errors === 'object') {
    const parts: string[] = [];
    for (const [key, val] of Object.entries(errors as Record<string, unknown>)) {
      const msg = formatDrfErrors(val);
      if (msg) {
        parts.push(key === 'non_field_errors' ? msg : `${key}: ${msg}`);
      }
    }
    return parts.join('; ');
  }
  return '';
}

export function extractApiError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    const statusPrefix = status ? `HTTP ${status}: ` : '';

    if (err.response) {
      const data = err.response.data;
      if (data && typeof data === 'object') {
        const record = data as Record<string, unknown>;
        const nested = formatDrfErrors(record.errors);
        if (typeof record.detail === 'string' && record.detail.trim()) {
          return nested ? `${statusPrefix}${record.detail} (${nested})` : `${statusPrefix}${record.detail}`;
        }
        if (typeof record.error === 'string' && record.error.trim()) {
          return `${statusPrefix}${record.error}`;
        }
        if (typeof record.message === 'string' && record.message.trim()) {
          return `${statusPrefix}${record.message}`;
        }
        const flattened = formatDrfErrors(record);
        if (flattened) {
          return `${statusPrefix}${flattened}`;
        }
      } else if (typeof data === 'string' && data.trim()) {
        const stripped = data.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
        if (stripped) {
          return `${statusPrefix}${stripped.slice(0, 240)}`;
        }
      }
      return `${statusPrefix}${err.response.statusText || 'Server returned an error.'}`;
    }

    const activeOrigin = normalizeApiOrigin(useAppStore.getState().apiOrigin) ?? useAppStore.getState().defaultApiOrigin;
    if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT' || /timeout/i.test(err.message)) {
      return `Request timed out waiting for the Django backend at ${activeOrigin}. Check backend logs or try again.`;
    }
    if (err.code === 'ERR_CANCELED') {
      return 'Request was cancelled.';
    }
    const pageOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    const corsHint = pageOrigin ? ` and CORS allows ${pageOrigin}` : '';
    return `Unable to reach the Django backend at ${activeOrigin}. Confirm it is running locally${corsHint}, or check Settings -> Backend URL.`;
  }
  return err instanceof Error ? err.message : 'Unexpected error occurred';
}

export async function checkBackendHealth(overrideOrigin?: string): Promise<BackendHealth> {
  const { apiOrigin, defaultApiOrigin, setBackendHealth } = useAppStore.getState();
  const origin = normalizeApiOrigin(overrideOrigin ?? apiOrigin) ?? defaultApiOrigin;
  try {
    const res = await axios.get(`${origin}/api/health/`, { timeout: HEALTH_TIMEOUT_MS });
    const data = res.data as Record<string, unknown>;
    if (data && (data.status === 'ok' || data.status === 'degraded')) {
      const health: BackendHealth = {
        status: data.status === 'degraded' ? 'degraded' : 'ok',
        httpStatus: res.status,
        service: String(data.service ?? 'flowcraft-django'),
        version: String(data.version ?? '1.0'),
        database: String(data.database ?? 'configured'),
        database_engine: typeof data.database_engine === 'string' ? data.database_engine : undefined,
        execution_mode: data.execution_mode === 'celery' ? 'celery' : 'sync',
        scheduler_mode:
          data.scheduler_mode === 'celery' || data.scheduler_mode === 'external' || data.scheduler_mode === 'disabled'
            ? data.scheduler_mode
            : undefined,
        external_scheduler_configured:
          typeof data.external_scheduler_configured === 'boolean' ? data.external_scheduler_configured : undefined,
        gemini_configured: typeof data.gemini_configured === 'boolean' ? data.gemini_configured : undefined,
        gmail_configured: typeof data.gmail_configured === 'boolean' ? data.gmail_configured : undefined,
        redis_configured: typeof data.redis_configured === 'boolean' ? data.redis_configured : undefined,
        redis_connected: typeof data.redis_connected === 'boolean' ? data.redis_connected : undefined,
        redis: String(data.redis ?? 'not configured'),
        time_zone: String(data.time_zone ?? 'Asia/Kolkata'),
        checkedAt: Date.now(),
        error: typeof data.detail === 'string' ? data.detail : undefined,
      };
      setBackendHealth(health);
      return health;
    }
    const detail =
      typeof data?.detail === 'string'
        ? data.detail
        : typeof data?.database === 'string' && data.database !== 'connected'
          ? `Database status: ${data.database}`
          : 'Unexpected health payload from backend.';
    const health: BackendHealth = {
      status: 'error',
      httpStatus: res.status,
      database: typeof data?.database === 'string' ? data.database : undefined,
      checkedAt: Date.now(),
      error: `HTTP ${res.status}: ${detail}`,
    };
    setBackendHealth(health);
    return health;
  } catch (error) {
    const hasHttpResponse = axios.isAxiosError(error) && Boolean(error.response);
    const httpStatus = axios.isAxiosError(error) ? error.response?.status : undefined;
    const health: BackendHealth = {
      status: hasHttpResponse ? 'error' : 'offline',
      httpStatus,
      checkedAt: Date.now(),
      error: extractApiError(error),
    };
    setBackendHealth(health);
    return health;
  }
}

export const authApi = {
  async login(payload: { email: string; password: string }) {
    const res = await apiClient.post('/api/v1/auth/login/', payload);
    return res.data as { access: string; refresh: string; user: UserProfile };
  },
  async register(payload: { email: string; full_name: string; password: string; workspace_name?: string }) {
    const res = await apiClient.post('/api/v1/auth/register/', payload);
    return res.data as { message: string; user: UserProfile };
  },
  async logout(refresh: string | null) {
    await apiClient.post('/api/v1/auth/logout/', { refresh });
  },
  async requestPasswordReset(email: string) {
    const res = await apiClient.post('/api/v1/auth/password-reset/', { email });
    return res.data as { message: string };
  },
  async confirmPasswordReset(payload: { uid: string; token: string; new_password: string }) {
    const res = await apiClient.post('/api/v1/auth/password-reset/confirm/', payload);
    return res.data as { message: string };
  },
  async verifyEmail(payload: { uid: string; token: string }) {
    const res = await apiClient.post('/api/v1/auth/verify-email/', payload);
    return res.data as { message: string };
  },
  async profile() {
    const res = await apiClient.get('/api/v1/auth/me/');
    return res.data as UserProfile;
  },
};

export const dashboardApi = {
  async getStats() {
    const res = await apiClient.get('/api/v1/dashboard/stats/');
    return res.data as DashboardStats;
  },
};

export const workflowApi = {
  async list(params?: Record<string, string>) {
    const res = await apiClient.get('/api/v1/workflows/', { params });
    return (res.data.results ?? res.data) as WorkflowRecord[];
  },
  async get(id: string) {
    const res = await apiClient.get(`/api/v1/workflows/${id}/`);
    return res.data as WorkflowRecord;
  },
  async create(payload: Partial<WorkflowRecord>) {
    const normalizedPayload = payload.nodes
      ? { ...payload, nodes: normalizeWorkflowNodesGeminiModels(payload.nodes).nodes }
      : payload;
    const res = await apiClient.post('/api/v1/workflows/', normalizedPayload);
    return res.data as WorkflowRecord;
  },
  async update(id: string, payload: Partial<WorkflowRecord>) {
    const normalizedPayload = payload.nodes
      ? { ...payload, nodes: normalizeWorkflowNodesGeminiModels(payload.nodes).nodes }
      : payload;
    const res = await apiClient.patch(`/api/v1/workflows/${id}/`, normalizedPayload);
    return res.data as WorkflowRecord;
  },
  async remove(id: string) {
    await apiClient.delete(`/api/v1/workflows/${id}/`);
  },
  async duplicate(id: string) {
    const res = await apiClient.post(`/api/v1/workflows/${id}/duplicate/`);
    return res.data as WorkflowRecord;
  },
  async validate(id: string) {
    const res = await apiClient.post(`/api/v1/workflows/${id}/validate/`);
    return res.data as { valid: boolean; errors: string[]; execution_order: string[] };
  },
  async execute(id: string, inputPayload: Record<string, unknown> = {}) {
    const res = await apiClient.post(
      `/api/v1/workflows/${id}/execute/`,
      { input: inputPayload },
      { timeout: EXECUTION_TIMEOUT_MS }
    );
    return res.data as WorkflowExecutionRecord;
  },
  async testNode(id: string, payload: { node_id: string; input: Record<string, unknown> }) {
    const res = await apiClient.post(`/api/v1/workflows/${id}/test-node/`, payload, {
      timeout: EXECUTION_TIMEOUT_MS,
    });
    return res.data as Record<string, unknown>;
  },
  async exportJson(id: string) {
    const res = await apiClient.get(`/api/v1/workflows/${id}/export/`);
    return res.data as Record<string, unknown>;
  },
  async importJson(payload: Record<string, unknown>) {
    const normalizedPayload = Array.isArray(payload.nodes)
      ? {
          ...payload,
          nodes: normalizeWorkflowNodesGeminiModels(payload.nodes as WorkflowGraphNode[]).nodes,
        }
      : payload;
    const res = await apiClient.post('/api/v1/workflows/import/', normalizedPayload);
    return res.data as WorkflowRecord;
  },
};

export const executionApi = {
  async list(params?: Record<string, string>) {
    const res = await apiClient.get('/api/v1/executions/', { params });
    return (res.data.results ?? res.data) as WorkflowExecutionRecord[];
  },
  async get(id: string) {
    const res = await apiClient.get(`/api/v1/executions/${id}/`);
    return res.data as WorkflowExecutionRecord;
  },
  async cancel(id: string) {
    const res = await apiClient.post(`/api/v1/executions/${id}/cancel/`);
    return res.data as WorkflowExecutionRecord;
  },
};

export const credentialApi = {
  async list() {
    const res = await apiClient.get('/api/v1/credentials/');
    return (res.data.results ?? res.data) as CredentialRecord[];
  },
  async create(payload: { name: string; credential_type: string; secret_payload: Record<string, string> }) {
    const res = await apiClient.post('/api/v1/credentials/', payload);
    return res.data as CredentialRecord;
  },
  async remove(id: string) {
    await apiClient.delete(`/api/v1/credentials/${id}/`);
  },
  async test(id: string) {
    const res = await apiClient.post(`/api/v1/credentials/${id}/test/`);
    return res.data as { status: string; detail: string };
  },
};

export const webhookApi = {
  async list() {
    const res = await apiClient.get('/api/v1/webhooks/');
    return (res.data.results ?? res.data) as WebhookEndpointRecord[];
  },
  async create(payload: {
    workflow_id: string;
    mode: 'test' | 'production';
    secret?: string;
    require_timestamp?: boolean;
  }) {
    const res = await apiClient.post('/api/v1/webhooks/', payload);
    return res.data as WebhookEndpointRecord;
  },
  async rotateSecret(id: string, secret?: string) {
    const res = await apiClient.post(`/api/v1/webhooks/${id}/rotate-secret/`, secret ? { secret } : {});
    return res.data as {
      id: string;
      has_secret: boolean;
      secret_rotated_at: string;
      grace_seconds: number;
      secret: string;
      detail: string;
    };
  },
  async events(id: string) {
    const res = await apiClient.get(`/api/v1/webhooks/${id}/events/`);
    return (res.data.results ?? res.data) as WebhookEventRecord[];
  },
  async remove(id: string) {
    await apiClient.delete(`/api/v1/webhooks/${id}/`);
  },
};

export const scheduleApi = {
  async list() {
    const res = await apiClient.get('/api/v1/schedules/');
    return (res.data.results ?? res.data) as ScheduleRecord[];
  },
  async create(payload: {
    workflow_id: string;
    cron_expression: string;
    timezone: string;
    description?: string;
    is_enabled?: boolean;
    missed_run_policy?: 'skip' | 'run_once';
  }) {
    const res = await apiClient.post('/api/v1/schedules/', payload);
    return res.data as ScheduleRecord;
  },
  async toggle(id: string, is_enabled: boolean) {
    const res = await apiClient.patch(`/api/v1/schedules/${id}/`, { is_enabled });
    return res.data as ScheduleRecord;
  },
  async remove(id: string) {
    await apiClient.delete(`/api/v1/schedules/${id}/`);
  },
};

export const systemApi = {
  async diagnostics() {
    const res = await apiClient.get('/api/v1/system/diagnostics/');
    return res.data as SystemDiagnosticsRecord;
  },
};

export const templateApi = {
  async list() {
    const res = await apiClient.get('/api/v1/templates/');
    return (res.data.results ?? res.data) as WorkflowTemplateRecord[];
  },
  async clone(slug: string) {
    const res = await apiClient.post(`/api/v1/templates/${slug}/clone/`);
    return res.data as WorkflowRecord;
  },
};

export const workspaceApi = {
  async activity() {
    const res = await apiClient.get('/api/v1/activity/');
    return (res.data.results ?? res.data) as ActivityLogRecord[];
  },
  async notifications() {
    const res = await apiClient.get('/api/v1/notifications/');
    return (res.data.results ?? res.data) as NotificationRecord[];
  },
  async markRead(id: string) {
    await apiClient.post(`/api/v1/notifications/${id}/read/`);
  },
};

export const integrationApi = {
  async list() {
    const res = await apiClient.get('/api/v1/integrations/');
    return res.data as IntegrationStatusRecord[];
  },
  async testConnection(payload: { integration: 'gemini' | 'gmail_oauth2'; credential_id?: string; model?: string }) {
    const res = await apiClient.post('/api/v1/integrations/test/', payload);
    return res.data as IntegrationTestResult;
  },
};
