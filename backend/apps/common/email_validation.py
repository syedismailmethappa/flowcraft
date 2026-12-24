"""Strict email address validation and header-injection protection for Gmail/console email nodes."""

from __future__ import annotations

import re

from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import validate_email as django_validate_email

_UNRESOLVED_TEMPLATE_RE = re.compile(r"\{\{|\}\}")
_CONTROL_CHAR_RE = re.compile(r"[\r\n\x00]")
_EMAIL_SIMPLE_RE = re.compile(r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$")


def validate_header_text(value: str, field_name: str) -> str:
    """Reject CR/LF/NUL characters to prevent email header injection."""
    text = str(value or "")
    if _CONTROL_CHAR_RE.search(text):
        raise ValueError(f"{field_name} contains forbidden newline or control characters.")
    return text.strip()


def validate_email_address(
    raw_value: object,
    *,
    field_name: str = "Recipient email",
    allow_empty: bool = False,
    allow_template: bool = False,
) -> str:
    """Validate a single recipient or Reply-To email address.

    Rejects empty values (unless allow_empty=True), unresolved templates (unless
    allow_template=True during static workflow save), multiple comma/semicolon-separated
    addresses, CR/LF/NUL header-injection characters, and malformed addresses.
    """
    if raw_value is None:
        cleaned = ""
    elif isinstance(raw_value, str):
        cleaned = raw_value
    else:
        raise ValueError(f"{field_name} must be a valid email address string.")

    if _CONTROL_CHAR_RE.search(cleaned):
        raise ValueError(f"{field_name} contains forbidden newline or control characters.")

    cleaned = cleaned.strip()
    if not cleaned:
        if allow_empty:
            return ""
        raise ValueError(f"{field_name} is required and cannot be empty.")

    if _UNRESOLVED_TEMPLATE_RE.search(cleaned):
        if allow_template:
            # Allow dynamic expressions like {{input.email}} on static save;
            # runtime validation enforces the resolved email address strictly.
            return cleaned
        raise ValueError(
            f"{field_name} contains an unresolved template expression ({cleaned!r}). "
            "Verify upstream node output provides a valid email address."
        )

    if any(sep in cleaned for sep in (",", ";", "<", ">")):
        raise ValueError(
            f"{field_name} must be a single plain email address (e.g. 'user@example.com')."
        )

    if not _EMAIL_SIMPLE_RE.match(cleaned):
        raise ValueError(f"{field_name} {cleaned!r} is not a valid email address.")

    try:
        django_validate_email(cleaned)
    except DjangoValidationError as exc:
        raise ValueError(f"{field_name} {cleaned!r} is not a valid email address.") from exc

    return cleaned
