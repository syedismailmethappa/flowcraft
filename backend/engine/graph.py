"""DAG validation, Kahn topological sorting, and branch dependency analysis."""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass, field
from typing import Any

from django.conf import settings


TRIGGER_TYPES = {"manual_trigger", "webhook_trigger", "schedule_trigger"}


@dataclass
class GraphValidationResult:
    valid: bool
    errors: list[str] = field(default_factory=list)
    execution_order: list[str] = field(default_factory=list)
    trigger_node_ids: list[str] = field(default_factory=list)
    incoming: dict[str, list[dict[str, Any]]] = field(default_factory=dict)
    outgoing: dict[str, list[dict[str, Any]]] = field(default_factory=dict)


def validate_graph(nodes: list[dict[str, Any]], edges: list[dict[str, Any]]) -> GraphValidationResult:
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

    return GraphValidationResult(
        valid=len(errors) == 0,
        errors=errors,
        execution_order=order,
        trigger_node_ids=trigger_ids,
        incoming=incoming,
        outgoing=outgoing,
    )
