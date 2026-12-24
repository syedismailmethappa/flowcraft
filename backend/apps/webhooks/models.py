import secrets
import uuid
from django.db import models
from apps.workflows.models import Workflow
from apps.workspaces.models import Workspace


def generate_public_webhook_id() -> str:
    return f"wh_{secrets.token_urlsafe(16)}"


def generate_webhook_secret() -> str:
    return f"whsec_{secrets.token_urlsafe(32)}"


class WebhookEndpoint(models.Model):
    MODE_CHOICES = [("test", "Test"), ("production", "Production")]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    public_webhook_id = models.CharField(max_length=80, unique=True, default=generate_public_webhook_id, db_index=True)
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="webhooks")
    workflow = models.ForeignKey(Workflow, on_delete=models.CASCADE, related_name="webhooks")
    mode = models.CharField(max_length=20, choices=MODE_CHOICES, default="test")
    is_active = models.BooleanField(default=True)
    encrypted_secret = models.TextField(blank=True)
    previous_encrypted_secret = models.TextField(blank=True)
    secret_rotated_at = models.DateTimeField(null=True, blank=True)
    require_timestamp = models.BooleanField(default=False)
    max_timestamp_skew_seconds = models.PositiveIntegerField(default=300)
    total_events = models.PositiveIntegerField(default=0)
    last_triggered_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)


class WebhookEvent(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    webhook = models.ForeignKey(WebhookEndpoint, on_delete=models.CASCADE, related_name="events")
    idempotency_key = models.CharField(max_length=128, db_index=True)
    status_code = models.PositiveIntegerField(default=200)
    signature_valid = models.BooleanField(default=True)
    payload_preview = models.JSONField(default=dict, blank=True)
    execution_id = models.UUIDField(null=True, blank=True)
    received_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["webhook", "idempotency_key"], name="uniq_webhook_idempotency"),
        ]
        ordering = ["-received_at"]
