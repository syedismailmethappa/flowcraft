import re
import uuid
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from apps.common.security import redact_secrets
from engine.expressions import render_value
from engine.registry import register_node


def _date_time(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    tz_name = str(config.get("timezone", "Asia/Kolkata"))
    fmt = str(config.get("format", "%Y-%m-%d %H:%M:%S"))
    now = datetime.now(ZoneInfo(tz_name))
    return {
        "iso": now.isoformat(),
        "unix": int(now.timestamp()),
        "formatted": now.strftime(fmt),
        "timezone": tz_name,
    }


def _generate_uuid(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    field_name = str(config.get("field_name", "id")).strip() or "id"
    return {field_name: str(uuid.uuid4())}


def _text_formatter(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    text = str(render_value(config.get("text", ""), context) or "")
    op = str(config.get("operation", "trim"))
    if op == "trim":
        out = text.strip()
    elif op == "upper":
        out = text.upper()
    elif op == "lower":
        out = text.lower()
    elif op == "title":
        out = text.title()
    elif op == "slug":
        out = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    else:
        raise ValueError(f"Unsupported formatter operation '{op}'.")
    return {"text": out}


def _math_ops(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    a = float(render_value(config.get("a", 0), context))
    b = float(render_value(config.get("b", 0), context))
    op = str(config.get("operation", "add"))
    if op == "add":
        res = a + b
    elif op == "subtract":
        res = a - b
    elif op == "multiply":
        res = a * b
    elif op == "divide":
        if b == 0:
            raise ValueError("Division by zero is not allowed.")
        res = a / b
    else:
        raise ValueError(f"Unsupported math operation '{op}'.")
    return {"result": res}


def _data_validator(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    raw_fields = str(config.get("required_fields", ""))
    required = [f.strip() for f in raw_fields.split(",") if f.strip()]
    data = context.get("input") or {}
    missing = [f for f in required if f not in data or str(data.get(f, "")).strip() == ""]
    if missing:
        raise ValueError(f"Validation failed. Missing required fields: {', '.join(missing)}.")
    return {"valid": True, **data}


def _log_output(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    label = str(config.get("label", "output"))
    message = render_value(config.get("message", context.get("input")), context)
    return {"label": label, "logged": redact_secrets(message)}


register_node("date_time", _date_time, allow_retry=False)
register_node("generate_uuid", _generate_uuid, allow_retry=False)
register_node("text_formatter", _text_formatter, allow_retry=False)
register_node("math_ops", _math_ops, allow_retry=False)
register_node("data_validator", _data_validator, allow_retry=False)
register_node("log_output", _log_output, allow_retry=False)
