import csv
import io
import json
from typing import Any

from apps.workflows.models import DataCollection, DataRecord
from engine.expressions import render_value
from engine.registry import register_node


def _parse_json_obj(raw: Any) -> dict[str, Any]:
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str) and raw.strip():
        parsed = json.loads(raw)
        if not isinstance(parsed, dict):
            raise ValueError("Expected a JSON object.")
        return parsed
    return {}


def _set_fields(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    fields = render_value(_parse_json_obj(config.get("fields", {})), context)
    if config.get("keep_input", True) and isinstance(context.get("input"), dict):
        return {**context["input"], **fields}
    return fields


def _json_parser(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    raw = render_value(config.get("raw_json", ""), context)
    if isinstance(raw, (dict, list)):
        return {"parsed": raw} if isinstance(raw, list) else raw
    parsed = json.loads(str(raw))
    return parsed if isinstance(parsed, dict) else {"parsed": parsed}


def _json_transform(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    mapping = _parse_json_obj(config.get("mapping", {}))
    return render_value(mapping, context)


def _csv_parser(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    text = str(render_value(config.get("csv_text", ""), context) or "")
    delimiter = str(config.get("delimiter", ","))[:1] or ","
    reader = csv.DictReader(io.StringIO(text), delimiter=delimiter)
    rows = list(reader)
    return {"rows": rows, "count": len(rows)}


def _save_record(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    collection_name = str(config.get("collection", "default")).strip()[:80]
    if not collection_name:
        raise ValueError("Collection name is required.")
    payload = render_value(_parse_json_obj(config.get("record", {})), context)
    collection, _ = DataCollection.objects.get_or_create(
        workspace_id=meta["workspace_id"],
        name=collection_name,
    )
    record = DataRecord.objects.create(collection=collection, data=payload)
    return {"record_id": str(record.id), "collection": collection_name, "data": payload}


def _read_records(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    collection_name = str(config.get("collection", "default")).strip()[:80]
    limit = max(1, min(int(config.get("limit", 25)), 200))
    collection = DataCollection.objects.filter(
        workspace_id=meta["workspace_id"],
        name=collection_name,
    ).first()
    if not collection:
        return {"collection": collection_name, "records": [], "count": 0}
    records = [
        {"id": str(r.id), "data": r.data, "created_at": r.created_at.isoformat()}
        for r in collection.records.order_by("-created_at")[:limit]
    ]
    return {"collection": collection_name, "records": records, "count": len(records)}


register_node("set_fields", _set_fields, allow_retry=False)
register_node("json_parser", _json_parser, allow_retry=False)
register_node("json_transform", _json_transform, allow_retry=False)
register_node("csv_parser", _csv_parser, allow_retry=False)
register_node("save_record", _save_record, allow_retry=False, has_side_effect=True)
register_node("read_records", _read_records, allow_retry=True)
