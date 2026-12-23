"""HTTP Request nodes with strict SSRF protection, DNS checks, and size bounds."""

from __future__ import annotations

import json
from typing import Any

import httpx

from apps.common.security import validate_outbound_url
from apps.credentials.services import resolve_credential_secret
from engine.expressions import render_value
from engine.registry import register_node

MAX_RESPONSE_BYTES = 1_048_576  # 1 MB


def _parse_dict(raw: Any) -> dict[str, Any]:
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str) and raw.strip():
        parsed = json.loads(raw)
        if not isinstance(parsed, dict):
            raise ValueError("Expected JSON object.")
        return parsed
    return {}


def _build_http_handler(method: str):
    def handler(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
        url = str(render_value(config.get("url", ""), context) or "").strip()
        validate_outbound_url(url)

        headers = {str(k): str(v) for k, v in render_value(_parse_dict(config.get("headers", {})), context).items()}
        query_params = render_value(_parse_dict(config.get("query_params", {})), context)
        timeout = max(1.0, min(float(config.get("timeout_seconds", 15)), 60.0))

        auth = None
        cred_id = config.get("credential_id")
        if cred_id:
            secret = resolve_credential_secret(str(cred_id), meta["workspace_id"])
            if "token" in secret:
                headers["Authorization"] = f"Bearer {secret['token']}"
            elif "username" in secret and "password" in secret:
                auth = (str(secret["username"]), str(secret["password"]))
            elif "header_name" in secret and "api_key" in secret:
                headers[str(secret["header_name"])] = str(secret["api_key"])

        json_body = None
        if method in {"POST", "PUT", "PATCH"}:
            json_body = render_value(_parse_dict(config.get("body", {})), context)

        with httpx.Client(timeout=timeout, follow_redirects=False) as client:
            response = client.request(method, url, headers=headers, params=query_params, json=json_body, auth=auth)
            # Re-validate redirects manually to defeat SSRF redirect bypasses
            redirects = 0
            while response.is_redirect and redirects < 3:
                location = response.headers.get("location")
                if not location:
                    break
                next_url = str(httpx.URL(url).join(location))
                validate_outbound_url(next_url)
                url = next_url
                response = client.request("GET", url, headers=headers, auth=auth)
                redirects += 1

            raw_bytes = response.content[:MAX_RESPONSE_BYTES]
            content_type = response.headers.get("content-type", "")
            if "application/json" in content_type:
                try:
                    parsed_body: Any = json.loads(raw_bytes.decode("utf-8", errors="replace"))
                except json.JSONDecodeError:
                    parsed_body = raw_bytes.decode("utf-8", errors="replace")
            else:
                parsed_body = raw_bytes.decode("utf-8", errors="replace")

            return {
                "status_code": response.status_code,
                "ok": 200 <= response.status_code < 300,
                "headers": dict(response.headers),
                "body": parsed_body,
            }

    return handler


for _method in ("GET", "POST", "PUT", "PATCH", "DELETE"):
    register_node(
        f"http_{_method.lower()}",
        _build_http_handler(_method),
        allow_retry=_method == "GET",
        has_side_effect=_method != "GET",
    )
