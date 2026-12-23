from typing import Any
from django.utils import timezone
from apps.common.security import decrypt_payload
from apps.credentials.models import Credential


def resolve_credential_secret(credential_id: str, workspace_id: str, *, expected_type: str | None = None) -> dict[str, Any]:
    cred = Credential.objects.filter(id=credential_id, workspace_id=workspace_id).first()
    if not cred:
        raise ValueError("Credential not found in your workspace.")
    if expected_type and cred.credential_type != expected_type:
        raise ValueError(f"Credential type mismatch: expected {expected_type}.")
    cred.last_used_at = timezone.now()
    cred.save(update_fields=["last_used_at"])
    return decrypt_payload(cred.encrypted_payload)
