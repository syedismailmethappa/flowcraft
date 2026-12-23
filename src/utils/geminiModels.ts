import type { WorkflowGraphNode } from '../types';

export interface GeminiModelOption {
  label: string;
  value: string;
}

export const GEMINI_NODE_TYPES = new Set<string>([
  'gemini_ai',
  'text_summarizer',
  'text_classifier',
  'text_generator',
  'information_extractor',
  'sentiment_analysis',
  'structured_json',
]);

export function isGeminiNodeType(nodeType: string): boolean {
  return GEMINI_NODE_TYPES.has(nodeType);
}

/**
 * Separate human-readable labels and backend-valid bare model IDs.
 * The default option stores an empty string so Django uses GEMINI_DEFAULT_MODEL.
 */
export const GEMINI_MODEL_OPTIONS: GeminiModelOption[] = [
  { label: 'Default (backend GEMINI_DEFAULT_MODEL)', value: '' },
  { label: 'Gemini 3.5 Flash Lite', value: 'gemini-3.5-flash-lite' },
  { label: 'Gemini 2.5 Flash Lite', value: 'gemini-2.5-flash-lite' },
  { label: 'Gemini 2.5 Flash', value: 'gemini-2.5-flash' },
  { label: 'Gemini 2.5 Pro', value: 'gemini-2.5-pro' },
  { label: 'Gemini 2.0 Flash', value: 'gemini-2.0-flash' },
];

const GEMINI_MODEL_LABEL_TO_ID: Record<string, string> = {
  default: '',
  'use default': '',
  'use default model': '',
  'gemini default model': '',
  'default (backend gemini_default_model)': '',
  'default (gemini_default_model)': '',
  'gemini 3.5 flash lite': 'gemini-3.5-flash-lite',
  'gemini 3.5 flash-lite': 'gemini-3.5-flash-lite',
  'gemini 2.5 flash lite': 'gemini-2.5-flash-lite',
  'gemini 2.5 flash-lite': 'gemini-2.5-flash-lite',
  'gemini 2.5 flash': 'gemini-2.5-flash',
  'gemini 2.5 pro': 'gemini-2.5-pro',
  'gemini 2.0 flash': 'gemini-2.0-flash',
  'gemini 2.0 flash lite': 'gemini-2.0-flash-lite',
  'gemini 2.0 flash-lite': 'gemini-2.0-flash-lite',
  'gemini 1.5 flash': 'gemini-1.5-flash',
  'gemini 1.5 pro': 'gemini-1.5-pro',
};

const GEMINI_MODEL_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const MODELS_PREFIX_RE = /^(?:models\/)+/i;

function stripSurroundingQuotes(value: string): string {
  let cleaned = value.trim();
  while (
    cleaned.length >= 2 &&
    cleaned[0] === cleaned[cleaned.length - 1] &&
    (cleaned[0] === '"' || cleaned[0] === "'")
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

function collapseSpacesLower(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Convert known Gemini display labels, surrounding quotes, or duplicated
 * `models/` prefixes into bare backend-valid model IDs.
 * Default labels map to `""` so Django uses GEMINI_DEFAULT_MODEL.
 */
export function normalizeGeminiModelSelection(raw: unknown): { value: string; changed: boolean } {
  if (raw === undefined || raw === null) {
    return { value: '', changed: false };
  }
  if (typeof raw !== 'string') {
    return { value: String(raw), changed: false };
  }

  let candidate = stripSurroundingQuotes(raw);
  if (!candidate) {
    return { value: '', changed: raw !== '' };
  }

  const withoutPrefix = stripSurroundingQuotes(candidate.replace(MODELS_PREFIX_RE, ''));
  const directLabelMatch = GEMINI_MODEL_LABEL_TO_ID[collapseSpacesLower(candidate)];
  if (directLabelMatch !== undefined) {
    return { value: directLabelMatch, changed: raw !== directLabelMatch };
  }

  const strippedLabelMatch = GEMINI_MODEL_LABEL_TO_ID[collapseSpacesLower(withoutPrefix)];
  if (strippedLabelMatch !== undefined) {
    return { value: strippedLabelMatch, changed: raw !== strippedLabelMatch };
  }

  if (
    candidate.toLowerCase().startsWith('http://') ||
    candidate.toLowerCase().startsWith('https://') ||
    candidate.toLowerCase().includes('generativelanguage.googleapis.com') ||
    candidate.toLowerCase().includes(':generatecontent') ||
    candidate.includes('?') ||
    candidate.includes('#') ||
    candidate.includes('{{') ||
    candidate.includes('}}')
  ) {
    return { value: candidate, changed: raw !== candidate };
  }

  // Only strip duplicated `models/` prefixes when the remainder is a valid bare model ID.
  if (withoutPrefix !== candidate && GEMINI_MODEL_ID_RE.test(withoutPrefix)) {
    return { value: withoutPrefix, changed: raw !== withoutPrefix };
  }

  return { value: candidate, changed: raw !== candidate };
}

/**
 * Mirror backend model validation rules for clear pre-save errors in the editor.
 * Returns null when valid, or a user-facing error message string when invalid.
 */
export function validateGeminiModelConfig(raw: unknown): string | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  if (typeof raw !== 'string') {
    return `Gemini model must be a string model ID (got ${typeof raw}). Leave empty for default.`;
  }

  const trimmed = stripSurroundingQuotes(raw);
  if (!trimmed) {
    return null;
  }

  if (trimmed.includes('{{') || trimmed.includes('}}')) {
    return `Gemini model "${trimmed}" contains an unresolved template expression. Select a model or leave empty for default.`;
  }

  const lowered = trimmed.toLowerCase();
  if (
    lowered.startsWith('http://') ||
    lowered.startsWith('https://') ||
    lowered.includes('generativelanguage.googleapis.com') ||
    lowered.includes(':generatecontent') ||
    trimmed.includes('?') ||
    trimmed.includes('#')
  ) {
    return `Gemini model "${trimmed}" must be a bare model ID (e.g. "gemini-3.5-flash-lite"), not a full URL.`;
  }

  const withoutPrefix = stripSurroundingQuotes(trimmed.replace(MODELS_PREFIX_RE, ''));
  if (!withoutPrefix || !GEMINI_MODEL_ID_RE.test(withoutPrefix)) {
    return `Invalid Gemini model ID "${trimmed}". Select a model from the dropdown or leave empty for backend GEMINI_DEFAULT_MODEL.`;
  }

  return null;
}

export function isPresetGeminiModel(value: string): boolean {
  return GEMINI_MODEL_OPTIONS.some((opt) => opt.value === value);
}

/**
 * Return a normalized copy of a node if it is one of the 7 Gemini nodes and
 * its `config.model` contains a known display label, whitespace/quotes, or
 * duplicated `models/` prefix. Non-string values are preserved so validation
 * surfaces them explicitly.
 */
export function normalizeNodeGeminiModel<T extends WorkflowGraphNode>(node: T): {
  node: T;
  changed: boolean;
} {
  const nodeType = String(node.data?.nodeType ?? '');
  if (!isGeminiNodeType(nodeType)) {
    return { node, changed: false };
  }

  const config = node.data?.config;
  if (!config || typeof config !== 'object' || !('model' in config)) {
    return { node, changed: false };
  }

  const rawModel = config.model;
  if (rawModel === undefined || rawModel === null) {
    return { node, changed: false };
  }
  if (typeof rawModel !== 'string') {
    return { node, changed: false };
  }

  const { value, changed } = normalizeGeminiModelSelection(rawModel);
  if (!changed) {
    return { node, changed: false };
  }

  return {
    node: {
      ...node,
      data: {
        ...node.data,
        config: {
          ...config,
          model: value,
        },
      },
    },
    changed: true,
  };
}

export function normalizeWorkflowNodesGeminiModels<T extends WorkflowGraphNode>(nodes: T[]): {
  nodes: T[];
  changedCount: number;
} {
  let changedCount = 0;
  const next = nodes.map((node) => {
    const result = normalizeNodeGeminiModel(node);
    if (result.changed) changedCount += 1;
    return result.node;
  });
  return { nodes: next, changedCount };
}
