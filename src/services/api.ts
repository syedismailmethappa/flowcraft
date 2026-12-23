import axios, { AxiosError } from 'axios';
import { useAppStore } from '../stores/appStore';
import type {
  ActivityLogRecord,
  BackendHealth,
  CredentialRecord,
  DashboardStats,
  IntegrationStatusRecord,
  IntegrationTestResult,
  NotificationRecord,
  ScheduleRecord,
  UserProfile,
  WebhookEndpointRecord,
  WorkflowExecutionRecord,
  WorkflowRecord,
  WorkflowTemplateRecord,
} from '../types';

export const apiClient = axios.create({
  timeout: 12000,
  headers: { 'Content-Type': 'application/json' },
});

apiClient.interceptors.request.use((config) => {
  const { apiOrigin, accessToken } = useAppStore.getState();
  config.baseURL = apiOrigin;
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as (typeof error.config & { _retry?: boolean }) | undefined;
    if (error.response?.status === 401 && originalRequest && !originalRequest._retry) {
      originalRequest._retry = true;
      const { refreshToken, apiOrigin, user, setSession, clearSession } = useAppStore.getState();
      if (refreshToken && user) {
        try {
          const res = await axios.post(`${apiOrigin}/api/v1/auth/token/refresh/`, {
            refresh: refreshToken,
          });
          setSession(res.data.access, res.data.refresh ?? refreshToken, user);
          originalRequest.headers = originalRequest.headers ?? {};
          originalRequest.headers.Authorization = `Bearer ${res.data.access}`;
          return apiClient.request(originalRequest);
        } catch {
          clearSession();
        }
      }
    }
    return Promise.reject(error);
  }
);

export function extractApiError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as Record<string, unknown> | undefined;
    if (data && typeof data.detail === 'string') return data.detail;
    if (data && typeof data.error === 'string') return data.error;
    if (data && typeof data.message === 'string') return data.message;
    if (!err.response) {
      return 'Unable to reach the Django backend. Start it locally or check Settings -> Backend URL.';
    }
    return `Request failed with status ${err.response.status}`;
  }
  return err instanceof Error ? err.message : 'Unexpected error occurred';
}

export async function checkBackendHealth(overrideOrigin?: string): Promise<BackendHealth> {
  const origin = (overrideOrigin ?? useAppStore.getState().apiOrigin).replace(/\/+$/, '');
  try {
    const res = await axios.get(`${origin}/api/health/`, { timeout: 2500 });
    const data = res.data as Record<string, unknown>;
    if (data && data.status === 'ok') {
      const health: BackendHealth = {
        status: 'ok',
        service: String(data.service ?? 'flowcraft-django'),
        version: String(data.version ?? '1.0'),
        database: String(data.database ?? 'configured'),
        database_engine: typeof data.database_engine === 'string' ? data.database_engine : undefined,
        execution_mode: data.execution_mode === 'celery' ? 'celery' : 'sync',
        gemini_configured: typeof data.gemini_configured === 'boolean' ? data.gemini_configured : undefined,
        gmail_configured: typeof data.gmail_configured === 'boolean' ? data.gmail_configured : undefined,
        redis_configured: typeof data.redis_configured === 'boolean' ? data.redis_configured : undefined,
        redis: String(data.redis ?? 'not configured'),
        time_zone: String(data.time_zone ?? 'Asia/Kolkata'),
        checkedAt: Date.now(),
      };
      useAppStore.getState().setBackendHealth(health);
      return health;
    }
    throw new Error('Unexpected health payload');
  } catch (error) {
    const health: BackendHealth = {
      status: 'offline',
      checkedAt: Date.now(),
      error: extractApiError(error),
    };
    useAppStore.getState().setBackendHealth(health);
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
    const res = await apiClient.post('/api/v1/workflows/', payload);
    return res.data as WorkflowRecord;
  },
  async update(id: string, payload: Partial<WorkflowRecord>) {
    const res = await apiClient.patch(`/api/v1/workflows/${id}/`, payload);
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
    const res = await apiClient.post(`/api/v1/workflows/${id}/execute/`, { input: inputPayload });
    return res.data as WorkflowExecutionRecord;
  },
  async testNode(id: string, payload: { node_id: string; input: Record<string, unknown> }) {
    const res = await apiClient.post(`/api/v1/workflows/${id}/test-node/`, payload);
    return res.data as Record<string, unknown>;
  },
  async exportJson(id: string) {
    const res = await apiClient.get(`/api/v1/workflows/${id}/export/`);
    return res.data as Record<string, unknown>;
  },
  async importJson(payload: Record<string, unknown>) {
    const res = await apiClient.post('/api/v1/workflows/import/', payload);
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
  async create(payload: { workflow_id: string; mode: 'test' | 'production'; secret?: string }) {
    const res = await apiClient.post('/api/v1/webhooks/', payload);
    return res.data as WebhookEndpointRecord;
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
  async create(payload: { workflow_id: string; cron_expression: string; timezone: string; description?: string; is_enabled?: boolean }) {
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
