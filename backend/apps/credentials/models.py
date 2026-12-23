import uuid
from django.db import models
from apps.workspaces.models import Workspace


class Credential(models.Model):
    TYPE_CHOICES = [
        ("gemini_api_key", "Gemini API Key"),
        ("gmail_oauth2", "Gmail OAuth2"),
        ("http_bearer", "HTTP Bearer Token"),
        ("http_basic", "HTTP Basic Auth"),
        ("api_key", "Generic API Key"),
    ]
    STATUS_CHOICES = [("untested", "Untested"), ("valid", "Valid"), ("invalid", "Invalid")]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="credentials", db_index=True)
    name = models.CharField(max_length=150)
    credential_type = models.CharField(max_length=40, choices=TYPE_CHOICES)
    encrypted_payload = models.TextField()
    masked_identifier = models.CharField(max_length=64)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="untested")
    last_used_at = models.DateTimeField(null=True, blank=True)
    last_tested_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]
