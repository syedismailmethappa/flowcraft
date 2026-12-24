"""Common security utilities: Fernet encryption, SSRF validation, and secret redaction."""

from __future__ import annotations

import base64
import hashlib
import ipaddress
import json
import socket
from typing import Any
from urllib.parse import urlparse

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings

SENSITIVE_KEYS = {
    "api_key",
    "apikey",
    "authorization",
    "password",
    "secret",
    "token",
    "access_token",
    "refresh_token",
    "client_secret",
    "credential",
    "x-api-key",
    "x-flowcraft-signature",
    "webhook_secret",
    "encrypted_secret",
    "previous_encrypted_secret",
}


def get_fernet() -> Fernet:
    key = getattr(settings, "FIELD_ENCRYPTION_KEY", "").strip()
    if key:
        return Fernet(key.encode("utf-8"))
    if getattr(settings, "DEBUG", False):
        # Deterministic dev-only fallback derived from SECRET_KEY so local SQLite tests work immediately
        digest = hashlib.sha256(settings.SECRET_KEY.encode("utf-8")).digest()
        return Fernet(base64.urlsafe_b64encode(digest))
    raise RuntimeError("FIELD_ENCRYPTION_KEY must be configured in production.")


def encrypt_payload(data: dict[str, Any]) -> str:
    raw = json.dumps(data).encode("utf-8")
    return get_fernet().encrypt(raw).decode("utf-8")


def decrypt_payload(ciphertext: str) -> dict[str, Any]:
    try:
        raw = get_fernet().decrypt(ciphertext.encode("utf-8"))
        return json.loads(raw.decode("utf-8"))
    except (InvalidToken, json.JSONDecodeError) as exc:
        raise ValueError("Unable to decrypt credential. Verify FIELD_ENCRYPTION_KEY matches.") from exc


def mask_secret(value: str) -> str:
    if not value:
        return "configured"
    if len(value) <= 6:
        return "••••••"
    return f"{value[:3]}••••{value[-3:]}"


def redact_secrets(value: Any) -> Any:
    if isinstance(value, dict):
        return {
            k: "[REDACTED]" if str(k).lower() in SENSITIVE_KEYS else redact_secrets(v)
            for k, v in value.items()
        }
    if isinstance(value, list):
        return [redact_secrets(item) for item in value]
    return value


def _is_blocked_ip(ip_str: str) -> bool:
    ip = ipaddress.ip_address(ip_str)
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def validate_outbound_url(url: str) -> None:
    """Protect against SSRF by checking scheme, host allowlist, and resolved IP addresses."""
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"}:
        raise ValueError(f"Unsupported URL scheme '{parsed.scheme}'. Only http and https are allowed.")
    host = (parsed.hostname or "").strip().lower()
    if not host:
        raise ValueError("URL must include a valid hostname.")

    # Always block cloud metadata endpoints
    if host in {"metadata.google.internal", "169.254.169.254"}:
        raise ValueError("Access to cloud metadata endpoints is blocked.")

    allowlist = set(getattr(settings, "HTTP_DEV_ALLOWLIST", []) or [])
    if getattr(settings, "DEBUG", False) and host in allowlist:
        return

    if host in {"localhost"}:
        raise ValueError("Access to loopback addresses is blocked by default.")

    try:
        addr_info = socket.getaddrinfo(host, None)
    except socket.gaierror as exc:
        raise ValueError(f"DNS lookup failed for host '{host}'.") from exc

    for entry in addr_info:
        ip_str = entry[4][0]
        if _is_blocked_ip(ip_str):
            raise ValueError(f"Blocked outbound request to restricted IP address {ip_str}.")
