"""Real server-side connection test helpers for Gemini API and Gmail OAuth2.

Neither helper ever logs, returns, or persists secrets, nor sends emails or
consumes unnecessary generation quota.
"""

from __future__ import annotations

from typing import Any

from django.conf import settings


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

    target_model = (model or "gemini-helium").strip()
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
