"""Email notification (local console backend) and Gmail API OAuth2 sending nodes."""

from __future__ import annotations

import base64
from email.message import EmailMessage
from typing import Any

from django.conf import settings
from django.core.mail import send_mail

from apps.common.email_validation import validate_email_address, validate_header_text
from apps.credentials.services import resolve_credential_secret
from engine.expressions import render_value
from engine.registry import register_node


def _console_email(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    recipient = validate_email_address(
        render_value(config.get("to", ""), context),
        field_name="Recipient email (To)",
        allow_empty=False,
        allow_template=False,
    )
    subject = validate_header_text(
        str(render_value(config.get("subject", "FlowCraft Notification"), context) or ""),
        field_name="Subject",
    )
    body = str(render_value(config.get("body", ""), context) or "")
    send_mail(
        subject=subject,
        message=body,
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[recipient],
        fail_silently=False,
    )
    return {"sent": True, "backend": settings.EMAIL_BACKEND, "to": recipient, "subject": subject}


def _gmail_send(config: dict[str, Any], context: dict[str, Any], meta: dict[str, Any]) -> dict[str, Any]:
    recipient = validate_email_address(
        render_value(config.get("to", ""), context),
        field_name="Recipient email (To)",
        allow_empty=False,
        allow_template=False,
    )
    reply_to = validate_email_address(
        render_value(config.get("reply_to", ""), context),
        field_name="Reply-To email",
        allow_empty=True,
        allow_template=False,
    )
    subject = validate_header_text(
        str(render_value(config.get("subject", ""), context) or ""),
        field_name="Subject",
    )
    body = str(render_value(config.get("body", ""), context) or "")
    email_format = str(config.get("format", "plain")).strip().lower()
    if email_format not in {"plain", "html"}:
        email_format = "plain"

    from apps.integrations.services import (
        is_gmail_env_configured,
        user_can_use_env_credentials,
        workspace_can_use_env_credentials,
    )

    workspace_id = str(meta.get("workspace_id", ""))
    cred_id = str(config.get("credential_id") or "").strip()
    if cred_id:
        secret = resolve_credential_secret(cred_id, workspace_id, expected_type="gmail_oauth2")
        client_id = str(secret.get("client_id", "")).strip()
        client_secret = str(secret.get("client_secret", "")).strip()
        refresh_token = str(secret.get("refresh_token", "")).strip()
        if not (client_id and client_secret and refresh_token):
            raise ValueError("Selected Gmail OAuth2 credential is missing required fields.")
    else:
        if not is_gmail_env_configured():
            raise ValueError(
                "Gmail OAuth2 credentials are incomplete or not configured. "
                "Select a saved Gmail credential in the Credentials Vault or configure GOOGLE_GMAIL_* in backend/.env."
            )
        actor_user = meta.get("actor_user")
        authorized = (
            user_can_use_env_credentials(actor_user)
            if actor_user is not None
            else workspace_can_use_env_credentials(workspace_id)
        )
        if not authorized:
            raise PermissionError(
                "You are not authorized to use shared backend Gmail OAuth2 environment credentials. "
                "Select a saved Gmail credential in your Credentials Vault."
            )
        client_id = str(settings.GOOGLE_GMAIL_CLIENT_ID).strip()
        client_secret = str(settings.GOOGLE_GMAIL_CLIENT_SECRET).strip()
        refresh_token = str(settings.GOOGLE_GMAIL_REFRESH_TOKEN).strip()

    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials
    from googleapiclient.discovery import build

    creds = Credentials(
        token=None,
        refresh_token=refresh_token,
        token_uri="https://oauth2.googleapis.com/token",
        client_id=client_id,
        client_secret=client_secret,
        scopes=["https://www.googleapis.com/auth/gmail.send"],
    )
    creds.refresh(Request())

    service = build("gmail", "v1", credentials=creds, cache_discovery=False)
    msg = EmailMessage()
    msg["To"] = recipient
    msg["Subject"] = subject
    if reply_to:
        msg["Reply-To"] = reply_to
    if email_format == "html":
        msg.set_content("View this message in an HTML-capable client.")
        msg.add_alternative(body, subtype="html")
    else:
        msg.set_content(body)

    encoded = base64.urlsafe_b64encode(msg.as_bytes()).decode("utf-8")
    try:
        sent = service.users().messages().send(userId="me", body={"raw": encoded}).execute()
    except Exception as exc:
        err_text = str(exc)
        if "invalid to header" in err_text.lower():
            raise ValueError(
                f"Gmail rejected recipient header for {recipient!r}. "
                "Ensure the 'To' field resolves to a single valid email address."
            ) from exc
        if "401" in err_text or "403" in err_text or "invalid_grant" in err_text.lower():
            raise PermissionError(
                "Gmail OAuth2 authorization failed. Re-verify your refresh token and OAuth2 credentials."
            ) from exc
        raise RuntimeError(f"Gmail delivery failed: {err_text[:280]}") from exc
    return {"sent": True, "message_id": sent.get("id"), "to": recipient, "subject": subject}


# Side-effect nodes must NEVER be automatically retried
register_node("console_email", _console_email, allow_retry=False, has_side_effect=True)
register_node("gmail_send", _gmail_send, allow_retry=False, has_side_effect=True)
