import json
from typing import Any
from engine.registry import register_node


def _manual_trigger(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    incoming = context.get("input") or {}
    if incoming:
        return dict(incoming)
    raw = config.get("sample_payload")
    if isinstance(raw, dict):
        return dict(raw)
    if isinstance(raw, str) and raw.strip():
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            return parsed
        return {"value": parsed}
    return {}


def _webhook_trigger(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    return dict(context.get("input") or {})


def _schedule_trigger(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    return {
        "triggered_by": "schedule",
        "cron_expression": config.get("cron_expression", ""),
        "timezone": config.get("timezone", "Asia/Kolkata"),
        **(context.get("input") or {}),
    }


register_node("manual_trigger", _manual_trigger, allow_retry=False)
register_node("webhook_trigger", _webhook_trigger, allow_retry=False)
register_node("schedule_trigger", _schedule_trigger, allow_retry=False)
