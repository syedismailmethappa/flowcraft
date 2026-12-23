const SAFE_EXPRESSION_PATTERN = /\{\{\s*([a-zA-Z0-9_.\-]+)\s*\}\}/g;

export interface ExpressionValidation {
  valid: boolean;
  variables: string[];
  errors: string[];
}

export function validateExpressionSyntax(text: string): ExpressionValidation {
  const variables: string[] = [];
  const errors: string[] = [];
  const openCount = (text.match(/\{\{/g) ?? []).length;
  const closeCount = (text.match(/\}\}/g) ?? []).length;

  if (openCount !== closeCount) {
    errors.push('Unbalanced {{ }} expression braces.');
  }

  let match: RegExpExecArray | null;
  SAFE_EXPRESSION_PATTERN.lastIndex = 0;
  while ((match = SAFE_EXPRESSION_PATTERN.exec(text)) !== null) {
    const path = match[1];
    const root = path.split('.')[0];
    if (!['input', 'nodes', 'workflow', 'execution'].includes(root)) {
      errors.push(`Unsupported variable root "${root}" in {{${path}}}. Use input, nodes, workflow, or execution.`);
    }
    variables.push(path);
  }

  if (/\b(eval|exec|__import__|Function|constructor|prototype)\b/.test(text)) {
    errors.push('Disallowed keyword inside expression.');
  }

  return { valid: errors.length === 0, variables, errors };
}

export function suggestVariables(upstreamNodes: Array<{ id: string; label: string }>): string[] {
  const suggestions = [
    '{{input.email}}',
    '{{input.message}}',
    '{{input.name}}',
    '{{workflow.id}}',
    '{{execution.id}}',
  ];
  for (const n of upstreamNodes) {
    suggestions.push(`{{nodes.${n.id}.output}}`);
    suggestions.push(`{{nodes.${n.id}.output.text}}`);
  }
  return suggestions;
}
