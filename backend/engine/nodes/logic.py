import time
from typing import Any
from engine.expressions import render_value
from engine.registry import register_node


def _compare(left: Any, op: str, right: Any) -> bool:
    if op == "equals":
        return str(left) == str(right)
    if op == "not_equals":
        return str(left) != str(right)
    if op == "contains":
        return str(right) in str(left)
    if op == "gt":
        return float(left) > float(right)
    if op == "lt":
        return float(left) < float(right)
    if op == "is_empty":
        return left is None or str(left).strip() == ""
    if op == "not_empty":
        return left is not None and str(left).strip() != ""
    raise ValueError(f"Unsupported operator '{op}'.")


def _if_else(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    left = render_value(config.get("left", ""), context)
    right = render_value(config.get("right", ""), context)
    op = str(config.get("operator", "equals"))
    matched = _compare(left, op, right)
    return {
        "result": matched,
        "branch": "true" if matched else "false",
        "input": context.get("input"),
        "_selected_branch": "true" if matched else "false",
    }


def _switch_node(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    value = str(render_value(config.get("value", ""), context) or "")
    case_a = str(config.get("case_a", ""))
    case_b = str(config.get("case_b", ""))
    if case_a and value == case_a:
        branch = "case_a"
    elif case_b and value == case_b:
        branch = "case_b"
    else:
        branch = "default"
    return {"value": value, "branch": branch, "_selected_branch": branch}


def _filter_node(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    items = render_value(config.get("items_path", []), context)
    if not isinstance(items, list):
        raise ValueError("Filter node requires an array input.")
    field = str(config.get("field", "")).strip()
    expected = str(config.get("equals", ""))
    filtered = [item for item in items if isinstance(item, dict) and str(item.get(field)) == expected]
    return {"items": filtered, "count": len(filtered)}


def _merge_node(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    inputs = context.get("all_branch_inputs") or []
    strategy = str(config.get("strategy", "combine"))
    if strategy == "array":
        return {"branches": inputs, "count": len(inputs)}
    combined: dict[str, Any] = {}
    for item in inputs:
        if isinstance(item, dict):
            combined.update(item)
    return combined


def _delay_node(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    seconds = float(config.get("seconds", 1))
    bounded = max(0.0, min(seconds, 30.0))
    time.sleep(bounded)
    return {"delayed_seconds": bounded, **(context.get("input") or {})}


register_node("if_else", _if_else, allow_retry=False)
register_node("switch_node", _switch_node, allow_retry=False)
register_node("filter_node", _filter_node, allow_retry=False)
register_node("merge_node", _merge_node, allow_retry=False)
register_node("delay_node", _delay_node, allow_retry=False)
