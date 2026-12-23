"""Restricted expression parser for FlowCraft AI.

Supports references such as:
- {{input.email}}
- {{nodes.webhook.output.name}}
- {{nodes.gemini.output.text}}
- {{workflow.id}}
- {{execution.id}}

Never uses Python eval() or exec().
"""

from __future__ import annotations

import re
from typing import Any

EXPRESSION_RE = re.compile(r"\{\{\s*([a-zA-Z0-9_.\-]+)\s*\}\}")
ALLOWED_ROOTS = {"input", "nodes", "workflow", "execution"}
DISALLOWED_SEGMENTS = {"__class__", "__dict__", "__globals__", "__builtins__", "__subclasses__"}


class ExpressionError(ValueError):
    """Raised when an expression uses an unsupported root or malformed syntax."""


def _lookup_path(context: dict[str, Any], path: str) -> Any:
    parts = path.split(".")
    if not parts or parts[0] not in ALLOWED_ROOTS:
        raise ExpressionError(
            f"Unsupported variable root '{parts[0] if parts else path}'. "
            "Allowed roots: input, nodes, workflow, execution."
        )
    current: Any = context
    for segment in parts:
        if segment in DISALLOWED_SEGMENTS or segment.startswith("__"):
            raise ExpressionError(f"Disallowed attribute segment '{segment}'.")
        if isinstance(current, dict):
            if segment in current:
                current = current[segment]
            else:
                return None
        elif isinstance(current, list):
            try:
                idx = int(segment)
                current = current[idx]
            except (ValueError, IndexError):
                return None
        else:
            return None
    return current


def validate_expression(text: str) -> list[str]:
    errors: list[str] = []
    if text.count("{{") != text.count("}}"):
        errors.append("Unbalanced '{{' or '}}' expression braces.")
    for match in EXPRESSION_RE.finditer(text):
        path = match.group(1)
        root = path.split(".")[0]
        if root not in ALLOWED_ROOTS:
            errors.append(f"Unsupported root '{root}' in '{{{{{path}}}}}'.")
        if "__" in path:
            errors.append(f"Disallowed segment in '{{{{{path}}}}}'.")
    return errors


def render_value(value: Any, context: dict[str, Any]) -> Any:
    """Recursively resolve {{expression}} templates in strings, dicts, and lists."""
    if isinstance(value, str):
        stripped = value.strip()
        full_match = EXPRESSION_RE.fullmatch(stripped)
        if full_match:
            return _lookup_path(context, full_match.group(1))

        def replace(match: re.Match[str]) -> str:
            resolved = _lookup_path(context, match.group(1))
            return "" if resolved is None else str(resolved)

        return EXPRESSION_RE.sub(replace, value)

    if isinstance(value, dict):
        return {k: render_value(v, context) for k, v in value.items()}

    if isinstance(value, list):
        return [render_value(item, context) for item in value]

    return value
