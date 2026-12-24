"""Real Google Gemini API node handlers using the official google-genai Python SDK."""

from __future__ import annotations

import json
import logging
import re
from typing import Any

from django.conf import settings

from apps.credentials.services import resolve_credential_secret
from engine.expressions import render_value
from engine.registry import register_node

logger = logging.getLogger(__name__)

_NON_RETRYABLE_STATUS_CODES = {400, 401, 403, 404}
_NON_RETRYABLE_MSG_RE = re.compile(
    r"\b(?:400|401|403|404)\b|INVALID_ARGUMENT|API_KEY_INVALID|UNAUTHENTICATED|PERMISSION_DENIED|NOT_FOUND",
    re.IGNORECASE,
)


class GeminiNonRetryableError(RuntimeError):
    """Raised for Gemini client errors (HTTP 400/401/403/404) that must not be retried."""

    retryable = False


def _is_non_retryable_error(exc: Exception) -> bool:
    for attr in ("code", "status_code"):
        val = getattr(exc, attr, None)
        if isinstance(val, int) and val in _NON_RETRYABLE_STATUS_CODES:
            return True
    return bool(_NON_RETRYABLE_MSG_RE.search(str(exc)))


def _get_gemini_client(config: dict[str, Any], meta: dict[str, Any]):
    from apps.integrations.services import (
        is_gemini_env_configured,
        user_can_use_env_credentials,
        workspace_can_use_env_credentials,
    )

    api_key = ""
    workspace_id = str(meta.get("workspace_id", ""))
    cred_id = str(config.get("credential_id") or "").strip()
    if cred_id:
        secret = resolve_credential_secret(cred_id, workspace_id, expected_type="gemini_api_key")
        api_key = str(secret.get("api_key", "")).strip()
        if not api_key:
            raise ValueError("Selected Gemini credential does not contain a valid API key.")
    else:
        if not is_gemini_env_configured():
            raise ValueError(
                "Gemini API key is not configured. Add a Gemini credential in the Credentials Vault "
                "or set GEMINI_API_KEY in backend/.env."
            )
        actor_user = meta.get("actor_user")
        authorized = (
            user_can_use_env_credentials(actor_user)
            if actor_user is not None
            else workspace_can_use_env_credentials(workspace_id)
        )
        if not authorized:
            raise PermissionError(
                "You are not authorized to use shared backend Gemini environment credentials. "
                "Select a saved Gemini credential in your Credentials Vault."
            )
        api_key = str(getattr(settings, "GEMINI_API_KEY", "")).strip()

    try:
        from google import genai
    except ImportError as exc:
        raise RuntimeError("google-genai SDK is not installed. Run pip install -r requirements.txt.") from exc
    return genai.Client(api_key=api_key)


def _call_gemini(
    config: dict[str, Any],
    context: dict[str, Any],
    meta: dict[str, Any],
    *,
    prompt: str,
    system_instruction: str = "",
    json_output: bool = False,
    json_schema: dict[str, Any] | None = None,
) -> dict[str, Any]:
    from apps.integrations.services import normalize_gemini_model

    model = normalize_gemini_model(config.get("model"))
    max_tokens = int(config.get("max_output_tokens") or 1024)
    client = _get_gemini_client(config, meta)

    try:
        from google.genai import types

        cfg_kwargs: dict[str, Any] = {"max_output_tokens": max_tokens}
        if system_instruction:
            cfg_kwargs["system_instruction"] = system_instruction
        if json_output:
            cfg_kwargs["response_mime_type"] = "application/json"
            if json_schema:
                cfg_kwargs["response_schema"] = json_schema
        timeout_s = max(5, min(int(getattr(settings, "MAX_EXECUTION_TIMEOUT_SECONDS", 60)), 120))
        http_opts_cls = getattr(types, "HttpOptions", None)
        if http_opts_cls is not None:
            cfg_kwargs["http_options"] = http_opts_cls(timeout=timeout_s * 1000)

        # Never log API keys or credentials; log resolved model identifier with repr() for diagnostics.
        logger.info("Executing Gemini node_id=%r model=%r", meta.get("node_id"), model)

        response = client.models.generate_content(
            model=model,
            contents=prompt,
            config=types.GenerateContentConfig(**cfg_kwargs),
        )
        text = getattr(response, "text", None)
        if not text:
            raise RuntimeError("Gemini returned an empty or safety-blocked response.")
        result: dict[str, Any] = {"text": text, "model": model}
        if json_output:
            try:
                result["json"] = json.loads(text)
            except json.JSONDecodeError as exc:
                raise RuntimeError(f"Gemini returned invalid JSON: {exc}") from exc
        return result
    except (GeminiNonRetryableError, ValueError, PermissionError, RuntimeError):
        raise
    except Exception as exc:
        msg = str(exc)
        upper = msg.upper()
        exc_code = next(
            (getattr(exc, attr) for attr in ("code", "status_code") if isinstance(getattr(exc, attr, None), int)),
            None,
        )
        if isinstance(exc, TimeoutError) or "TIMEOUT" in upper or "TIMED OUT" in upper or "DEADLINE_EXCEEDED" in upper:
            raise RuntimeError(
                f"Gemini request timed out for model {model!r}. Please retry or simplify the prompt."
            ) from exc
        if exc_code == 429 or re.search(r"\b429\b", msg) or "RESOURCE_EXHAUSTED" in upper:
            raise GeminiNonRetryableError(
                "Gemini quota exhausted or rate limit reached (HTTP 429). Retry later or check usage limits."
            ) from exc
        if (
            exc_code in {401, 403}
            or re.search(r"\b(?:401|403)\b", msg)
            or "API_KEY_INVALID" in upper
            or "UNAUTHENTICATED" in upper
            or "PERMISSION_DENIED" in upper
        ):
            raise GeminiNonRetryableError(
                "Gemini API key was rejected (HTTP 401/403). Verify your credential in the vault."
            ) from exc
        if exc_code == 404 or re.search(r"\b404\b", msg) or "NOT_FOUND" in upper:
            raise GeminiNonRetryableError(
                f"Gemini model {model!r} was not found or is unavailable (HTTP 404)."
            ) from exc
        if exc_code == 400 or re.search(r"\b400\b", msg) or "INVALID_ARGUMENT" in upper:
            raise GeminiNonRetryableError(
                f"Gemini rejected the request for model {model!r} (HTTP 400): {msg}"
            ) from exc
        if _is_non_retryable_error(exc):
            raise GeminiNonRetryableError(f"Gemini request failed for model {model!r}: {msg}") from exc
        raise RuntimeError(f"Gemini request failed: {msg}") from exc


def _gemini_ai(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    prompt = str(render_value(config.get("prompt", ""), context) or "").strip()
    if not prompt:
        raise ValueError("Gemini AI node requires a non-empty prompt.")
    system_instruction = str(render_value(config.get("system_instruction", ""), context) or "")
    json_output = bool(config.get("json_output", False))
    return _call_gemini(config, context, meta, prompt=prompt, system_instruction=system_instruction, json_output=json_output)


def _text_summarizer(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    text = str(render_value(config.get("text", ""), context) or "").strip()
    style = str(config.get("style", "bullets"))
    if not text:
        raise ValueError("Text Summarizer requires source text.")
    return _call_gemini(
        config,
        context,
        meta,
        prompt=f"Summarize the following text in {style} style:\n\n{text}",
        system_instruction="Provide an accurate, concise summary without inventing details.",
    )


def _text_classifier(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    text = str(render_value(config.get("text", ""), context) or "").strip()
    categories = str(config.get("categories", "general"))
    return _call_gemini(
        config,
        context,
        meta,
        prompt=f"Classify this text into exactly one category from [{categories}]. Return JSON with keys 'label' and 'reason'.\n\n{text}",
        system_instruction="Respond only with valid JSON.",
        json_output=True,
    )


def _text_generator(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    instructions = str(render_value(config.get("instructions", ""), context) or "").strip()
    tone = str(config.get("tone", "professional"))
    return _call_gemini(
        config,
        context,
        meta,
        prompt=instructions,
        system_instruction=f"Write clearly in a {tone} tone.",
    )


def _information_extractor(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    text = str(render_value(config.get("text", ""), context) or "").strip()
    fields = str(config.get("fields", "name, email"))
    return _call_gemini(
        config,
        context,
        meta,
        prompt=f"Extract these fields as a JSON object ({fields}). Use null if missing.\n\n{text}",
        system_instruction="Return only valid JSON.",
        json_output=True,
    )


def _sentiment_analysis(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    text = str(render_value(config.get("text", ""), context) or "").strip()
    return _call_gemini(
        config,
        context,
        meta,
        prompt=f"Analyze sentiment as 'positive', 'neutral', or 'negative'. Return JSON with 'sentiment' and 'reason'.\n\n{text}",
        system_instruction="Return only valid JSON.",
        json_output=True,
    )


def _structured_json(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    prompt = str(render_value(config.get("prompt", ""), context) or "").strip()
    raw_schema = config.get("schema", "{}")
    schema = json.loads(raw_schema) if isinstance(raw_schema, str) else raw_schema
    return _call_gemini(
        config,
        context,
        meta,
        prompt=prompt,
        system_instruction="Return strictly valid JSON conforming to the provided schema.",
        json_output=True,
        json_schema=schema if isinstance(schema, dict) and schema else None,
    )


register_node("gemini_ai", _gemini_ai, allow_retry=True)
register_node("text_summarizer", _text_summarizer, allow_retry=True)
register_node("text_classifier", _text_classifier, allow_retry=True)
register_node("text_generator", _text_generator, allow_retry=True)
register_node("information_extractor", _information_extractor, allow_retry=True)
register_node("sentiment_analysis", _sentiment_analysis, allow_retry=True)
register_node("structured_json", _structured_json, allow_retry=True)
