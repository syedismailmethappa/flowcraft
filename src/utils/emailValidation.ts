const UNRESOLVED_TEMPLATE_RE = /\{\{|\}\}/;
const CONTROL_CHAR_RE = /[\r\n\0]/;
const EMAIL_SIMPLE_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;

/**
 * Validate a single static recipient or Reply-To email address on the frontend.
 * Dynamic template expressions (e.g. `{{input.email}}`) are allowed at edit time
 * and validated strictly by the Django backend after expression resolution.
 */
export function validateEmailConfig(
  rawValue: unknown,
  options: { fieldName: string; allowEmpty?: boolean; allowTemplate?: boolean }
): string | null {
  const { fieldName, allowEmpty = false, allowTemplate = true } = options;

  if (rawValue === undefined || rawValue === null) {
    return allowEmpty ? null : `${fieldName} is required and cannot be empty.`;
  }
  if (typeof rawValue !== 'string') {
    return `${fieldName} must be a valid email address string.`;
  }
  if (CONTROL_CHAR_RE.test(rawValue)) {
    return `${fieldName} contains forbidden newline or control characters.`;
  }

  const trimmed = rawValue.trim();
  if (!trimmed) {
    return allowEmpty ? null : `${fieldName} is required and cannot be empty.`;
  }

  if (UNRESOLVED_TEMPLATE_RE.test(trimmed)) {
    if (allowTemplate) {
      return null;
    }
    return `${fieldName} contains an unresolved template expression.`;
  }

  if (/[,;<>]/.test(trimmed)) {
    return `${fieldName} must be a single plain email address (e.g. user@example.com).`;
  }

  if (!EMAIL_SIMPLE_RE.test(trimmed)) {
    return `${fieldName} "${trimmed}" is not a valid email address.`;
  }

  return null;
}
