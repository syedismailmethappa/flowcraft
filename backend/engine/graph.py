"""DAG validation, Kahn topological sorting, and branch dependency analysis."""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from typing import Any

from django.conf import settings


TRIGGER_TYPES = {"manual_trigger", "webhook_trigger", "schedule_trigger"}
GEMINI_NODE_TYPES = {
    "gemini_ai",
    "text_summarizer",
    "text_classifier",
    "text_generator",
    "information_extractor",
    "sentiment_analysis",
    "structured_json",
}
GMAIL_NODE_TYPES = {"gmail_send"}
NODE_CREDENTIAL_REQUIREMENTS: dict[str, tuple[str, str]] = {
    **{t: ("gemini_api_key", "Gemini Credential") for t in GEMINI_NODE_TYPES},
    **{t: ("gmail_oauth2", "Gmail OAuth2 Credential") for t in GMAIL_NODE_TYPES},
}


def validate_node_credentials(
    nodes: list[dict[str, Any]],
    *,
    workspace_id: str | None = None,
    user=None,
) -> list[str]:
    """Validate explicit credential references and authorized env fallback consistently.

    Non-credential nodes (triggers, conditions, transforms, merge, log, console email, etc.)
    never require credential authorization or database lookups.
    """
    errors: list[str] = []
    can_use_env: bool | None = None
    env_configured: dict[str, bool] | None = None
    credential_model = None

    def _get_credential_model():
        nonlocal credential_model
        if credential_model is None:
            from apps.credentials.models import Credential
            credential_model = Credential
        return credential_model

    def _ensure_env_context() -> tuple[bool, dict[str, bool]]:
        nonlocal can_use_env, env_configured
        if can_use_env is None or env_configured is None:
            from apps.integrations.services import (
                is_gemini_env_configured,
                is_gmail_env_configured,
                user_can_use_env_credentials,
                workspace_can_use_env_credentials,
            )

            if user is not None:
                can_use_env = user_can_use_env_credentials(user)
            elif workspace_id is not None:
                can_use_env = workspace_can_use_env_credentials(workspace_id)
            else:
                can_use_env = False

            env_configured = {
                "gemini_api_key": is_gemini_env_configured(),
                "gmail_oauth2": is_gmail_env_configured(),
            }
        return can_use_env, env_configured

    for node in nodes:
        data = node.get("data") or {}
        node_type = str(data.get("nodeType", ""))
        label = str(data.get("label") or node_type)
        config = data.get("config") or {}
        cred_id = str(config.get("credential_id") or "").strip()

        req = NODE_CREDENTIAL_REQUIREMENTS.get(node_type)
        if not req:
            # For non-required credential nodes (e.g. HTTP nodes), only validate explicit credential_id
            if cred_id and workspace_id:
                Credential = _get_credential_model()
                try:
                    exists = Credential.objects.filter(id=cred_id, workspace_id=workspace_id).exists()
                except Exception:
                    exists = False
                if not exists:
                    errors.append(f'Node "{label}" references a credential that does not exist in your workspace.')
            continue

        expected_type, field_label = req
        if cred_id:
            if not workspace_id:
                continue
            Credential = _get_credential_model()
            try:
                cred = Credential.objects.filter(id=cred_id, workspace_id=workspace_id).first()
            except Exception:
                cred = None
            if not cred:
                errors.append(
                    f'Node "{label}" references a "{field_label}" that does not exist in your workspace.'
                )
            elif cred.credential_type != expected_type:
                errors.append(
                    f'Node "{label}" has a credential type mismatch for "{field_label}" (expected {expected_type}).'
                )
            continue

        # No explicit credential selected -> check backend .env fallback authorization (fail-closed)
        allowed, configured_map = _ensure_env_context()
        if configured_map.get(expected_type, False):
            if not allowed:
                errors.append(
                    f'Node "{label}" requires a saved "{field_label}". '
                    "Shared backend environment credentials are restricted to authorized accounts."
                )
        else:
            errors.append(
                f'Node "{label}" is missing required field "{field_label}". '
                "Select a saved credential in the Credentials Vault or configure backend .env credentials."
            )

    return errors


@dataclass
class GraphValidationResult:
    valid: bool
    errors: list[str] = field(default_factory=list)
    execution_order: list[str] = field(default_factory=list)
    trigger_node_ids: list[str] = field(default_factory=list)
    incoming: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    outgoing: dict[str, list[dict[str, Any]]] = field(default_factory=dict)


def validate_graph(
    nodes: list[dict[str, Any]],
    edges: list[dict[str, Any]],
    *,
    workspace_id: str | None = None,
    user=None,
) -> GraphValidationResult:
    errors: list[str] = []

    if not nodes:
        return GraphValidationResult(valid=False, errors=["Workflow must contain at least one node."])

    max_nodes = getattr(settings, "MAX_WORKFLOW_NODES", 100)
    if len(nodes) > max_nodes:
        return GraphValidationResult(
            valid=False,
            errors=[f"Workflow exceeds the maximum limit of {max_nodes} nodes."],
        )

    node_map: dict[str, dict[str, Any]] = {}
    for node in nodes:
        nid = str(node.get("id", "")).strip()
        if not nid:
            errors.append("Every node must have a non-empty id.")
            continue
        if nid in node_map:
            errors.append(f"Duplicate node id '{nid}'.")
            continue
        node_map[nid] = node

    trigger_ids = [
        nid
        for nid, node in node_map.items()
        if (node.get("data") or {}).get("nodeType") in TRIGGER_TYPES
    ]
    if not trigger_ids:
        errors.append("Workflow must include at least one Trigger node.")

    incoming: dict[str, list[dict[str, Any]]] = {nid: [] for nid in node_map}
    outgoing: dict[str, list[dict[str, Any]]] = {nid: [] for nid in node_map}
    in_degree: dict[str, int] = {nid: 0 for nid in node_map}

    for edge in edges:
        src = str(edge.get("source", ""))
        tgt = str(edge.get("target", ""))
        if src not in node_map or tgt not in node_map:
            errors.append(f"Edge '{edge.get('id', '?')}' references missing node '{src}' -> '{tgt}'.")
            continue
        if src == tgt:
            errors.append(f"Self-loop detected on node '{src}'.")
            continue
        outgoing[src].append(edge)
        incoming[tgt].append(edge)
        in_degree[tgt] += 1

    queue = deque([nid for nid, deg in in_degree.items() if deg == 0])
    order: list[str] = []
    while queue:
        current = queue.popleft()
        order.append(current)
        for edge in outgoing[current]:
            nxt = edge["target"]
            in_degree[nxt] -= 1
            if in_degree[nxt] == 0:
                queue.append(nxt)

    if len(order) != len(node_map):
        errors.append("Cycle detected. Only directed acyclic graphs (DAGs) are supported.")

    # Validate explicit model values on Gemini nodes (empty falls back to GEMINI_DEFAULT_MODEL)
    # and static recipient/Reply-To email addresses on email nodes.
    from apps.common.email_validation import validate_email_address
    from apps.integrations.services import normalize_gemini_model

    for node in nodes:
        data = node.get("data") or {}
        node_type = str(data.get("nodeType", ""))
        config = data.get("config")
        if not isinstance(config, dict):
            continue
        label = str(data.get("label") or node_type)
        if node_type in GEMINI_NODE_TYPES and "model" in config:
            try:
                normalize_gemini_model(config.get("model"), allow_empty=True)
            except ValueError as exc:
                errors.append(f'Node "{label}": {exc}')
        if node_type in {"gmail_send", "console_email"}:
            if "to" in config:
                try:
                    validate_email_address(
                        config.get("to"),
                        field_name="Recipient email (To)",
                        allow_empty=False,
                        allow_template=True,
                    )
                except ValueError as exc:
                    errors.append(f'Node "{label}": {exc}')
            if node_type == "gmail_send" and config.get("reply_to"):
                try:
                    validate_email_address(
                        config.get("reply_to"),
                        field_name="Reply-To email",
                        allow_empty=True,
                        allow_template=True,
                    )
                except ValueError as exc:
                    errors.append(f'Node "{label}": {exc}')

    if workspace_id is not None or user is not None:
        errors.extend(validate_node_credentials(nodes, workspace_id=workspace_id, user=user))

    return GraphValidationResult(
        valid=len(errors) == 0,
        errors=errors,
        execution_order=order,
        trigger_node_ids=trigger_ids,
        incoming=incoming,
        outgoing=outgoing,
    )
