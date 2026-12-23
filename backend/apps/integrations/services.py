"""Real server-side connection test helpers for Gemini API and Gmail OAuth2.

Neither helper ever logs, returns, or persists secrets, nor sends emails or
consumes unnecessary generation quota.
"""

from __future__ import annotations

import logging
import re
from typing import Any

from django.conf import settings

logger = logging.getLogger(__name__)

_GEMINI_MODEL_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
_MODELS_PREFIX_RE = re.compile(r"^(?:models/)+", re.IGNORECASE)


def _strip_surrounding_quotes(value: str) -> str:
    cleaned = value.strip()
    while len(cleaned) >= 2 and cleaned[0] == cleaned[-1] and cleaned[0] in {'"', "'"}:
        cleaned = cleaned[1:-1].strip()
    return cleaned


def normalize_gemini_model(
    raw_model: Any,
    *,
    default_model: str | None = None,
    allow_empty: bool = False,
) -> str:
    """Validate and normalize a Gemini model identifier to a bare model ID.

    Accepts a string (or None), strips whitespace/accidental quotes and duplicated
    leading 'models/' prefixes, rejects objects/arrays/numbers/booleans, unresolved
    templates, full API URLs, and malformed identifiers. Falls back to
    settings.GEMINI_DEFAULT_MODEL when empty.
    """
    if raw_model is None:
        candidate = ""
    elif isinstance(raw_model, str):
        candidate = _strip_surrounding_quotes(raw_model)
    else:
        raise ValueError(
            f"Gemini model must be a string, got {type(raw_model).__name__}. "
            "Leave empty to use GEMINI_DEFAULT_MODEL."
        )

    if not candidate:
        if allow_empty:
            return ""
        fallback = default_model if default_model is not None else getattr(settings, "GEMINI_DEFAULT_MODEL", "")
        if not isinstance(fallback, str):
            raise ValueError(
                f"Configured GEMINI_DEFAULT_MODEL must be a string, got {type(fallback).__name__}."
            )
        candidate = _strip_surrounding_quotes(fallback)
        if not candidate:
            raise ValueError(
                "Gemini model is not configured. Set GEMINI_DEFAULT_MODEL in backend/.env "
                "or specify a valid model name on the node."
            )

    if "{{" in candidate or "}}" in candidate:
        raise ValueError(
            f"Gemini model {candidate!r} contains an unresolved template expression. "
            "Use a concrete model ID (e.g. 'gemini-3.5-flash-lite') or leave empty for GEMINI_DEFAULT_MODEL."
        )

    lowered = candidate.lower()
    if (
        lowered.startswith("http://")
        or lowered.startswith("https://")
        or "generativelanguage.googleapis.com" in lowered
        or ":generatecontent" in lowered
        or "?" in candidate
        or "#" in candidate
    ):
        raise ValueError(
            f"Gemini model {candidate!r} must be a model ID (e.g. 'gemini-3.5-flash-lite'), not a full API URL."
        )

    candidate = _MODELS_PREFIX_RE.sub("", candidate).strip()
    candidate = _strip_surrounding_quotes(candidate)

    if not candidate:
        raise ValueError(
            "Gemini model name is empty after stripping prefix. "
            "Specify a model ID (e.g. 'gemini-3.5-flash-lite') or leave empty for GEMINI_DEFAULT_MODEL."
        )

    if not _GEMINI_MODEL_ID_RE.match(candidate):
        raise ValueError(
            f"Invalid Gemini model name format: {candidate!r}. "
            "Expected a model ID containing only letters, digits, dots, hyphens, or underscores "
            "(e.g. 'gemini-3.5-flash-lite')."
        )

    return candidate


def is_gemini_env_configured() -> bool:
    """Return True when GEMINI_API_KEY is configured in the backend environment."""
    return bool(str(getattr(settings, "GEMINI_API_KEY", "") or "").strip())


def is_gmail_env_configured() -> bool:
    """Return True when all three Gmail OAuth2 backend environment variables are set."""
    return bool(
        str(getattr(settings, "GOOGLE_GMAIL_CLIENT_ID", "") or "").strip()
        and str(getattr(settings, "GOOGLE_GMAIL_CLIENT_SECRET", "") or "").strip()
        and str(getattr(settings, "GOOGLE_GMAIL_REFRESH_TOKEN", "") or "").strip()
    )


def user_can_use_env_credentials(user) -> bool:
    """Determine whether a user is authorized to use shared backend .env credentials.

    Fail-closed policy:
    - Unauthenticated or inactive users are never allowed.
    - Django staff/superusers are allowed.
    - Users whose lowercase email appears in ENV_CREDENTIAL_ALLOWED_EMAILS are allowed.
    - In local DEBUG mode ONLY, when ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV is True AND
      ENV_CREDENTIAL_ALLOWED_EMAILS is empty, authenticated active users are allowed.
      Production settings hardcode ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV = False and DEBUG = False.
    """
    if user is None or not getattr(user, "is_authenticated", False) or not getattr(user, "is_active", False):
        return False

    if getattr(user, "is_superuser", False) or getattr(user, "is_staff", False):
        return True

    allowed_emails = {
        str(e).strip().lower()
        for e in (getattr(settings, "ENV_CREDENTIAL_ALLOWED_EMAILS", []) or [])
        if str(e).strip()
    }
    user_email = str(getattr(user, "email", "") or "").strip().lower()
    if allowed_emails:
        return user_email in allowed_emails

    return bool(
        getattr(settings, "DEBUG", False)
        and getattr(settings, "ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV", False)
    )


def workspace_can_use_env_credentials(workspace_id: str | None) -> bool:
    """Authorize background/webhook runs against the owning user of the workspace."""
    if not workspace_id:
        return False
    try:
        from apps.workspaces.models import Workspace

        ws = Workspace.objects.select_related("owner").filter(id=workspace_id).first()
        if not ws or not ws.owner:
            return False
        return user_can_use_env_credentials(ws.owner)
    except Exception:
        return False


def test_gemini_connection(api_key: str, model: str | None = None) -> dict[str, Any]:
    """Validate a Gemini API key and verify access to the configured model."""
    key = (api_key or "").strip()
    if not key:
        return {
            "ok": False,
            "status": "unconfigured",
            "detail": "GEMINI_API_KEY is not configured. Set it in backend/.env or store a Gemini credential in the Vault.",
        }

    try:
        target_model = normalize_gemini_model(model)
    except ValueError as exc:
        return {
            "ok": False,
            "status": "invalid_model",
            "detail": str(exc),
        }

    logger.info("Testing Gemini connection with model=%r", target_model)

    try:
        from google import genai
    except ImportError:
        return {
            "ok": False,
            "status": "missing_dependency",
            "detail": "google-genai SDK is not installed. Run pip install -r backend/requirements.txt.",
        }

    try:
        client = genai.Client(api_key=key)
        info = client.models.get(model=target_model)
        resolved = getattr(info, "name", target_model) or target_model
        return {
            "ok": True,
            "status": "valid",
            "model": resolved,
            "detail": f"Connected to Gemini API and verified access to model '{target_model}'.",
        }
    except Exception as exc:
        msg = str(exc)
        upper = msg.upper()
        if "401" in msg or "403" in msg or "API_KEY_INVALID" in upper or "INVALID" in upper and "KEY" in upper:
            return {
                "ok": False,
                "status": "invalid",
                "detail": "Gemini API key was rejected (401/403). Double-check the key in Google AI Studio.",
            }
        if "429" in msg or "RESOURCE_EXHAUSTED" in upper or "QUOTA" in upper:
            return {
                "ok": False,
                "status": "quota_exceeded",
                "detail": "Gemini quota exhausted or rate limit reached (429). Retry later or check usage limits.",
            }
        if "404" in msg or "NOT_FOUND" in upper:
            return {
                "ok": False,
                "status": "model_not_found",
                "detail": f"Gemini API key may be valid, but model '{target_model}' was not found or is unavailable (404).",
            }
        if "TIMEOUT" in upper or "TIMED OUT" in upper:
            return {
                "ok": False,
                "status": "timeout",
                "detail": "Connection to Gemini API timed out. Check outbound network access and try again.",
            }
        return {
            "ok": False,
            "status": "error",
            "detail": f"Gemini connection check failed: {msg[:240]}",
        }


def test_gmail_connection(client_id: str, client_secret: str, refresh_token: str) -> dict[str, Any]:
    """Refresh a Gmail OAuth2 access token to verify credentials without sending any email."""
    cid = (client_id or "").strip()
    csecret = (client_secret or "").strip()
    rtoken = (refresh_token or "").strip()
    missing = [
        name
        for name, val in [
            ("client_id", cid),
            ("client_secret", csecret),
            ("refresh_token", rtoken),
        ]
        if not val
    ]
    if missing:
        return {
            "ok": False,
            "status": "unconfigured",
            "detail": f"Gmail OAuth2 configuration is incomplete. Missing: {', '.join(missing)}.",
        }

    try:
        from google.auth.exceptions import RefreshError, TransportError
        from google.auth.transport.requests import Request
        from google.oauth2.credentials import Credentials
    except ImportError:
        return {
            "ok": False,
            "status": "missing_dependency",
            "detail": "Google auth libraries are not installed. Run pip install -r backend/requirements.txt.",
        }

    try:
        creds = Credentials(
            token=None,
            refresh_token=rtoken,
            token_uri="https://oauth2.googleapis.com/token",
            client_id=cid,
            client_secret=csecret,
            scopes=["https://www.googleapis.com/auth/gmail.send"],
        )
        creds.refresh(Request())
        if not creds.token:
            return {
                "ok": False,
                "status": "invalid",
                "detail": "OAuth2 token refresh returned no access token.",
            }
        return {
            "ok": True,
            "status": "valid",
            "detail": "Gmail OAuth2 refresh succeeded (no email was sent).",
        }
    except RefreshError as exc:
        msg = str(exc)
        if "invalid_grant" in msg.lower():
            return {
                "ok": False,
                "status": "invalid",
                "detail": "Gmail refresh token is expired or revoked (invalid_grant). Re-authorize via OAuth2.",
            }
        if "invalid_client" in msg.lower():
            return {
                "ok": False,
                "status": "invalid",
                "detail": "Gmail OAuth2 client ID or client secret is invalid (invalid_client).",
            }
        return {
            "ok": False,
            "status": "invalid",
            "detail": f"Gmail OAuth2 refresh failed: {msg[:200]}",
        }
    except TransportError:
        return {
            "ok": False,
            "status": "timeout",
            "detail": "Unable to reach Google OAuth2 token endpoint. Check outbound network access.",
        }
    except Exception as exc:
        return {
            "ok": False,
            "status": "error",
            "detail": f"Gmail connection test failed: {str(exc)[:200]}",
        }
