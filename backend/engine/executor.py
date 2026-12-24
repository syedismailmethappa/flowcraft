"""Real Python DAG workflow executor with retries, cancellation, redaction, and branch skipping."""

from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.utils import timezone as dj_timezone

from apps.common.security import redact_secrets
from engine.graph import validate_graph
from engine.registry import ensure_registry_loaded, get_registered_node


def _broadcast(execution_id: str, payload: dict[str, Any]) -> None:
    try:
        layer = get_channel_layer()
        if layer:
            async_to_sync(layer.group_send)(
                f"execution_{execution_id}",
                {"type": "execution.update", "payload": payload},
            )
    except Exception:
        # WebSocket broadcast is best-effort; REST polling remains available
        pass


def execute_workflow_graph(
    *,
    workflow_id: str,
    workspace_id: str,
    execution_id: str,
    nodes: list[dict[str, Any]],
    edges: list[dict[str, Any]],
    trigger_input: dict[str, Any],
    actor_user=None,
    is_cancelled: callable | None = None,
    on_node_start: callable | None = None,
    on_node_record: callable | None = None,
    max_retries: int = 2,
) -> dict[str, Any]:
    """Execute a saved workflow DAG synchronously and return detailed node records."""
    ensure_registry_loaded()
    graph = validate_graph(nodes, edges, workspace_id=workspace_id, user=actor_user)
    if not graph.valid:
        return {
            "status": "failed",
            "error_summary": "; ".join(graph.errors),
            "node_results": [],
            "final_output": None,
        }

    node_map = {str(n["id"]): n for n in nodes}
    context: dict[str, Any] = {
        "input": trigger_input or {},
        "nodes": {},
        "workflow": {"id": workflow_id, "workspace_id": workspace_id},
        "execution": {"id": execution_id},
    }

    node_status: dict[str, str] = {}
    selected_handles: dict[str, set[str]] = {}
    node_results: list[dict[str, Any]] = []
    final_output: Any = None
    overall_status = "completed"
    error_summary: str | None = None

    for node_id in graph.execution_order:
        if is_cancelled and is_cancelled():
            overall_status = "cancelled"
            error_summary = "Execution cancelled by user between steps."
            break

        node = node_map[node_id]
        data = node.get("data") or {}
        node_type = str(data.get("nodeType", ""))
        node_name = str(data.get("label", node_type))
        config = data.get("config") or {}
        incoming_edges = graph.incoming.get(node_id, [])

        # Determine if this node should be skipped due to unselected conditional branches
        active_inputs: list[Any] = []
        if incoming_edges:
            any_active = False
            for edge in incoming_edges:
                src = edge["source"]
                if node_status.get(src) != "completed":
                    continue
                handle = edge.get("sourceHandle")
                allowed = selected_handles.get(src)
                if allowed is not None and handle and handle not in allowed:
                    continue
                any_active = True
                src_out = context["nodes"].get(src, {}).get("output")
                if src_out is not None:
                    active_inputs.append(src_out)

            if not any_active:
                node_status[node_id] = "skipped"
                rec = {
                    "node_id": node_id,
                    "node_name": node_name,
                    "node_type": node_type,
                    "status": "skipped",
                    "started_at": dj_timezone.now(),
                    "finished_at": dj_timezone.now(),
                    "duration_ms": 0,
                    "retry_count": 0,
                    "input_data": None,
                    "output_data": None,
                    "error_message": None,
                }
                node_results.append(rec)
                if on_node_record:
                    on_node_record(rec)
                _broadcast(execution_id, {"node_id": node_id, "status": "skipped"})
                continue

        # Merge incoming payload for downstream nodes
        if len(active_inputs) == 1 and isinstance(active_inputs[0], dict):
            node_input = active_inputs[0]
        elif len(active_inputs) > 1:
            merged: dict[str, Any] = {}
            for item in active_inputs:
                if isinstance(item, dict):
                    merged.update(item)
            node_input = merged if merged else {"branches": active_inputs}
        else:
            node_input = dict(trigger_input or {})

        registered = get_registered_node(node_type)
        started_at = dj_timezone.now()
        t0 = time.perf_counter()

        if registered is None:
            err = f"Unknown node type '{node_type}'."
            node_status[node_id] = "failed"
            overall_status = "failed"
            error_summary = err
            rec = {
                "node_id": node_id,
                "node_name": node_name,
                "node_type": node_type,
                "status": "failed",
                "started_at": started_at,
                "finished_at": dj_timezone.now(),
                "duration_ms": int((time.perf_counter() - t0) * 1000),
                "retry_count": 0,
                "input_data": redact_secrets(node_input),
                "output_data": None,
                "error_message": err,
            }
            node_results.append(rec)
            if on_node_record:
                on_node_record(rec)
            break

        attempts = 0
        # Never automatically retry external side-effect nodes (e.g. email send)
        allowed_retries = 0 if (not registered.allow_retry or registered.has_side_effect) else max_retries
        last_error: str | None = None
        output: dict[str, Any] | None = None

        exec_context = {
            **context,
            "input": node_input if incoming_edges else (trigger_input or node_input),
            "all_branch_inputs": active_inputs,
        }

        if on_node_start:
            on_node_start(
                {
                    "node_id": node_id,
                    "node_name": node_name,
                    "node_type": node_type,
                    "started_at": started_at,
                    "input_data": redact_secrets(exec_context["input"]),
                }
            )
        _broadcast(execution_id, {"node_id": node_id, "node_name": node_name, "status": "running"})

        while attempts <= allowed_retries:
            try:
                output = registered.handler(
                    config,
                    exec_context,
                    {
                        "workspace_id": workspace_id,
                        "execution_id": execution_id,
                        "node_id": node_id,
                        "actor_user": actor_user,
                    },
                )
                last_error = None
                break
            except (PermissionError, ValueError) as exc:
                last_error = str(exc)
                attempts += 1
                break
            except Exception as exc:
                last_error = str(exc)
                attempts += 1
                if getattr(exc, "retryable", True) is False:
                    break
                if attempts <= allowed_retries:
                    time.sleep(min(0.25 * attempts, 1.0))

        duration_ms = int((time.perf_counter() - t0) * 1000)
        finished_at = dj_timezone.now()

        if last_error is not None or output is None:
            node_status[node_id] = "failed"
            overall_status = "failed"
            error_summary = f"Node '{node_name}' failed: {last_error}"
            rec = {
                "node_id": node_id,
                "node_name": node_name,
                "node_type": node_type,
                "status": "failed",
                "started_at": started_at,
                "finished_at": finished_at,
                "duration_ms": duration_ms,
                "retry_count": max(0, attempts - 1),
                "input_data": redact_secrets(exec_context["input"]),
                "output_data": None,
                "error_message": last_error,
            }
            node_results.append(rec)
            if on_node_record:
                on_node_record(rec)
            _broadcast(execution_id, {"node_id": node_id, "status": "failed", "error": last_error})
            break

        # Conditional nodes return _selected_branch to filter downstream edges
        selected_branch = output.pop("_selected_branch", None) if isinstance(output, dict) else None
        if selected_branch:
            selected_handles[node_id] = {str(selected_branch)}

        context["nodes"][node_id] = {"output": output}
        node_status[node_id] = "completed"
        final_output = output

        rec = {
            "node_id": node_id,
            "node_name": node_name,
            "node_type": node_type,
            "status": "completed",
            "started_at": started_at,
            "finished_at": finished_at,
            "duration_ms": duration_ms,
            "retry_count": attempts,
            "input_data": redact_secrets(exec_context["input"]),
            "output_data": redact_secrets(output),
            "error_message": None,
        }
        node_results.append(rec)
        if on_node_record:
            on_node_record(rec)
        _broadcast(execution_id, {"node_id": node_id, "status": "completed", "duration_ms": duration_ms})

    return {
        "status": overall_status,
        "error_summary": error_summary,
        "node_results": node_results,
        "final_output": redact_secrets(final_output) if final_output is not None else None,
        "finished_at": datetime.now(timezone.utc).isoformat(),
    }
