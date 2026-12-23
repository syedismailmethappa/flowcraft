"""Real server-side connection test helpers for Gemini API and Gmail OAuth2.

Neither helper ever logs, returns, or persists secrets, nor sends emails or
consumes unnecessary generation quota.
"""

from __future__ import annotations

from typing import Any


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
