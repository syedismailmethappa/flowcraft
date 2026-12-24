export type NodeCategory =
  | 'trigger'
  | 'ai'
  | 'logic'
  | 'data'
  | 'communication'
  | 'http'
  | 'utility';

export type NodeParamType =
  | 'string'
  | 'textarea'
  | 'number'
  | 'boolean'
  | 'select'
  | 'json'
  | 'keyvalue'
  | 'credential'
  | 'expression'
  | 'cron';

export interface NodeParamDefinition {
  key: string;
  label: string;
  type: NodeParamType;
  required?: boolean;
  defaultValue?: unknown;
  placeholder?: string;
  description?: string;
  options?: Array<{ label: string; value: string }>;
  credentialTypes?: CredentialType[];
  envFallbackIntegration?: 'gemini' | 'gmail_oauth2';
  min?: number;
  max?: number;
}

export interface NodeDefinition {
  type: string;
  name: string;
  category: NodeCategory;
  description: string;
  icon: string;
  color: string;
  inputs: string[];
  outputs: string[];
  requiresCredential?: CredentialType[];
  parameters: NodeParamDefinition[];
  helpText: string;
  isTrigger?: boolean;
}

export interface WorkflowNodeData extends Record<string, unknown> {
  label: string;
  nodeType: string;
  description?: string;
  config: Record<string, unknown>;
  credentialId?: string | null;
  executionStatus?: ExecutionStatus | 'skipped';
  executionDurationMs?: number;
  lastError?: string | null;
}

export interface WorkflowGraphNode {
  id: string;
  type: string;
  position: { x: number; y: number };
  data: WorkflowNodeData;
}

export interface WorkflowGraphEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  label?: string;
  animated?: boolean;
}

export type WorkflowStatus = 'active' | 'inactive' | 'archived';

export interface WorkflowRecord {
  id: string;
  name: string;
  description: string;
  status: WorkflowStatus;
  tags: string[];
  version: number;
  nodes: WorkflowGraphNode[];
  edges: WorkflowGraphEdge[];
  node_count: number;
  last_execution_at: string | null;
  last_execution_status: ExecutionStatus | null;
  created_at: string;
  updated_at: string;
  is_local_draft?: boolean;
}

export type ExecutionStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface NodeExecutionRecord {
  id: string;
  node_id: string;
  node_name: string;
  node_type: string;
  status: ExecutionStatus | 'skipped';
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number | null;
  retry_count: number;
  input_data: Record<string, unknown> | null;
  output_data: Record<string, unknown> | null;
  error_message: string | null;
}

export interface WorkflowExecutionRecord {
  id: string;
  workflow_id: string;
  workflow_name: string;
  workflow_version: number;
  trigger_type: string;
  actor_type?: 'user' | 'schedule' | 'webhook' | 'system';
  actor_email_snapshot?: string;
  status: ExecutionStatus;
  cancel_requested?: boolean;
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number | null;
  executed_node_count: number;
  error_summary: string | null;
  final_output?: Record<string, unknown> | null;
  node_executions?: NodeExecutionRecord[];
  created_at: string;
}

export type CredentialType =
  | 'gemini_api_key'
  | 'gmail_oauth2'
  | 'http_bearer'
  | 'http_basic'
  | 'api_key';

export interface CredentialRecord {
  id: string;
  name: string;
  credential_type: CredentialType;
  masked_identifier: string;
  status: 'untested' | 'valid' | 'invalid';
  last_used_at: string | null;
  last_tested_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface WebhookEndpointRecord {
  id: string;
  public_webhook_id: string;
  workflow_id: string;
  workflow_name: string;
  endpoint_url: string;
  mode: 'test' | 'production';
  is_active: boolean;
  has_secret: boolean;
  require_timestamp?: boolean;
  max_timestamp_skew_seconds?: number;
  secret_rotated_at?: string | null;
  total_events: number;
  last_triggered_at: string | null;
  created_at: string;
}

export interface WebhookEventRecord {
  id: string;
  webhook_id: string;
  idempotency_key: string;
  status_code: number;
  signature_valid: boolean;
  execution_id: string | null;
  received_at: string;
}

export interface ScheduleRecord {
  id: string;
  workflow_id: string;
  workflow_name: string;
  cron_expression: string;
  timezone: string;
  is_enabled: boolean;
  missed_run_policy?: 'skip' | 'run_once';
  next_run_at: string | null;
  last_run_at: string | null;
  last_status?: string;
  last_error?: string;
  last_execution_id?: string | null;
  description: string;
  created_at: string;
}

export interface WorkflowTemplateRecord {
  id: string;
  slug: string;
  name: string;
  category: string;
  description: string;
  tags: string[];
  required_credentials: CredentialType[];
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  nodes: WorkflowGraphNode[];
  edges: WorkflowGraphEdge[];
}

export interface DashboardStats {
  total_workflows: number;
  active_workflows: number;
  total_executions: number;
  successful_executions: number;
  failed_executions: number;
  success_rate: number | null;
  avg_duration_ms: number | null;
  ai_requests: number;
  daily_activity: Array<{ date: string; succeeded: number; failed: number }>;
  integration_status: Array<{ name: string; key: string; configured: boolean; note: string }>;
  system_health: {
    database: string;
    execution_mode: string;
    redis_configured: boolean;
    celery_note: string;
  };
}

export interface ActivityLogRecord {
  id: string;
  actor_email: string;
  action: string;
  target_type: string;
  target_name: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface NotificationRecord {
  id: string;
  title: string;
  message: string;
  level: 'info' | 'success' | 'warning' | 'error';
  is_read: boolean;
  created_at: string;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  is_email_verified: boolean;
  timezone: string;
  workspace_id: string;
  workspace_name: string;
  role: 'owner' | 'admin' | 'member';
}

export interface BackendHealth {
  status: 'ok' | 'degraded' | 'error' | 'offline';
  httpStatus?: number;
  service?: string;
  version?: string;
  database?: string;
  database_engine?: string;
  execution_mode?: 'sync' | 'celery';
  scheduler_mode?: 'celery' | 'external' | 'disabled';
  external_scheduler_configured?: boolean;
  gemini_configured?: boolean;
  gmail_configured?: boolean;
  redis_configured?: boolean;
  redis_connected?: boolean;
  redis?: string;
  time_zone?: string;
  checkedAt: number;
  error?: string;
}

export interface SystemDiagnosticsRecord {
  execution_mode: 'sync' | 'celery';
  scheduler_mode?: 'celery' | 'external' | 'disabled';
  external_scheduler_configured?: boolean;
  redis_connected: boolean;
  redis: string;
  celery_worker_available: boolean;
  celery_worker_count: number;
  celery_worker_status: string;
  scheduler_supported: boolean;
  scheduler_status?: string;
  scheduler_heartbeat_at?: string | null;
  enabled_schedules: number;
  pending_executions: number;
  running_executions: number;
  time_zone: string;
}

export interface IntegrationStatusRecord {
  key: string;
  name: string;
  configured: boolean;
  can_use_env?: boolean;
  default_model?: string;
  backend?: string;
  dev_allowlist?: string[];
}

export interface IntegrationTestResult {
  ok: boolean;
  status: string;
  detail: string;
  model?: string;
}
