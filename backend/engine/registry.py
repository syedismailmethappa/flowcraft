"""Reusable node registry mapping node types to execution handlers."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable

NodeHandler = Callable[[dict[str, Any], dict[str, Any], dict[str, Any]], dict[str, Any]]


@dataclass
class RegisteredNode:
    node_type: str
    handler: NodeHandler
    allow_retry: bool = True
    has_side_effect: bool = False


_REGISTRY: dict[str, RegisteredNode] = {}
_ALL_MODULES_LOADED = False


def register_node(node_type: str, handler: NodeHandler, *, allow_retry: bool = True, has_side_effect: bool = False) -> None:
    _REGISTRY[node_type] = RegisteredNode(
        node_type=node_type,
        handler=handler,
        allow_retry=allow_retry,
        has_side_effect=has_side_effect,
    )


def get_registered_node(node_type: str) -> RegisteredNode | None:
    return _REGISTRY.get(node_type)


def ensure_registry_loaded() -> None:
    global _ALL_MODULES_LOADED
    if _ALL_MODULES_LOADED:
        return
    # Always import every node module even if a caller previously imported one module directly
    # (which partially populates _REGISTRY).
    from engine.nodes import ai, communication, data, http, logic, triggers, utility  # noqa: F401
    _ALL_MODULES_LOADED = True
