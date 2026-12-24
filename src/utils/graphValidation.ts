import type { WorkflowGraphEdge, WorkflowGraphNode } from '../types';
import { getNodeDefinition } from '../nodes/registry';
import { validateEmailConfig } from './emailValidation';
import { isGeminiNodeType, validateGeminiModelConfig } from './geminiModels';

export interface EnvIntegrationAvailability {
  configured: boolean;
  canUseEnv: boolean;
}

export interface EnvCredentialValidationContext {
  isConnected: boolean;
  statusLoaded: boolean;
  gemini: EnvIntegrationAvailability;
  gmail_oauth2: EnvIntegrationAvailability;
}

export interface GraphValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  executionOrder: string[];
}

export function validateWorkflowGraph(
  nodes: WorkflowGraphNode[],
  edges: WorkflowGraphEdge[],
  envContext?: EnvCredentialValidationContext
): GraphValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (nodes.length === 0) {
    return { valid: false, errors: ['Workflow must contain at least one node.'], warnings: [], executionOrder: [] };
  }

  const nodeIds = new Set(nodes.map((n) => n.id));
  const triggers = nodes.filter((n) => getNodeDefinition(n.data.nodeType).isTrigger);

  if (triggers.length === 0) {
    errors.push('Add at least one Trigger node (Manual, Webhook, or Schedule).');
  } else if (triggers.length > 1) {
    warnings.push('Multiple triggers detected; execution uses the first connected trigger.');
  }

  // Kahn's topological sort for DAG cycle detection
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();
  for (const n of nodes) {
    inDegree.set(n.id, 0);
    adjacency.set(n.id, []);
  }

  for (const e of edges) {
    if (!nodeIds.has(e.source) || !nodeIds.has(e.target)) {
      errors.push(`Edge ${e.id} references a missing node.`);
      continue;
    }
    if (e.source === e.target) {
      errors.push(`Self-loop detected on node ${e.source}.`);
      continue;
    }
    adjacency.get(e.source)!.push(e.target);
    inDegree.set(e.target, (inDegree.get(e.target) ?? 0) + 1);
  }

  const queue: string[] = [];
  inDegree.forEach((deg, id) => {
    if (deg === 0) queue.push(id);
  });

  const executionOrder: string[] = [];
  while (queue.length > 0) {
    const current = queue.shift()!;
    executionOrder.push(current);
    for (const next of adjacency.get(current) ?? []) {
      const nextDeg = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) queue.push(next);
    }
  }

  if (executionOrder.length !== nodes.length) {
    errors.push('Cycle detected. FlowCraft AI requires a directed acyclic graph (DAG).');
  }

  for (const n of nodes) {
    const def = getNodeDefinition(n.data.nodeType);
    for (const param of def.parameters) {
      if (param.envFallbackIntegration) {
        const val = n.data.config?.[param.key];
        const hasExplicit = val !== undefined && val !== null && String(val).trim() !== '';
        if (!hasExplicit) {
          if (envContext && envContext.isConnected && envContext.statusLoaded) {
            const avail = envContext[param.envFallbackIntegration];
            if (avail.configured && avail.canUseEnv) {
              // Authorized to use backend .env fallback
            } else if (avail.configured && !avail.canUseEnv) {
              errors.push(
                `Node "${n.data.label}" requires a saved "${param.label}". Shared backend environment credentials are restricted to authorized accounts.`
              );
            } else {
              errors.push(
                `Node "${n.data.label}" is missing required field "${param.label}". Select a saved credential in the Credentials Vault or configure backend .env credentials.`
              );
            }
          } else if (envContext && envContext.isConnected && !envContext.statusLoaded) {
            warnings.push(
              `Checking backend environment credential authorization for node "${n.data.label}".`
            );
          } else {
            warnings.push(
              `Node "${n.data.label}" has no saved "${param.label}" selected. Connect to Django to verify default environment credential access.`
            );
          }
        }
      } else if (param.required) {
        const val = n.data.config?.[param.key];
        if (val === undefined || val === null || String(val).trim() === '') {
          errors.push(`Node "${n.data.label}" is missing required field "${param.label}".`);
        }
      }
      if (param.type === 'json') {
        const raw = n.data.config?.[param.key];
        if (typeof raw === 'string' && raw.trim() !== '') {
          try {
            JSON.parse(raw);
          } catch {
            errors.push(`Node "${n.data.label}" has invalid JSON in "${param.label}".`);
          }
        }
      }
    }
    if (isGeminiNodeType(n.data.nodeType) && n.data.config && 'model' in n.data.config) {
      const modelError = validateGeminiModelConfig(n.data.config.model);
      if (modelError) {
        errors.push(`Node "${n.data.label}": ${modelError}`);
      }
    }
    if (n.data.nodeType === 'gmail_send' || n.data.nodeType === 'console_email') {
      const toErr = validateEmailConfig(n.data.config?.to, {
        fieldName: 'Recipient email (To)',
        allowEmpty: false,
        allowTemplate: true,
      });
      if (toErr && !errors.includes(`Node "${n.data.label}" is missing required field "To".`)) {
        errors.push(`Node "${n.data.label}": ${toErr}`);
      }
      if (n.data.nodeType === 'gmail_send' && n.data.config?.reply_to) {
        const replyErr = validateEmailConfig(n.data.config.reply_to, {
          fieldName: 'Reply-To email',
          allowEmpty: true,
          allowTemplate: true,
        });
        if (replyErr) {
          errors.push(`Node "${n.data.label}": ${replyErr}`);
        }
      }
    }
  }

  return { valid: errors.length === 0, errors, warnings, executionOrder };
}
