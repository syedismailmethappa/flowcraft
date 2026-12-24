import uuid
from django.conf import settings
from django.db import models
from apps.workflows.models import Workflow
from apps.workspaces.models import Workspace


class Schedule(models.Model):
    MISSED_RUN_CHOICES = [
        ("skip", "Skip missed runs"),
        ("run_once", "Run once when recovered"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="schedules")
    workflow = models.ForeignKey(Workflow, on_delete=models.CASCADE, related_name="schedules")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_schedules",
    )
    cron_expression = models.CharField(max_length=100)
    timezone = models.CharField(max_length=64, default="Asia/Kolkata")
    is_enabled = models.BooleanField(default=True)
    missed_run_policy = models.CharField(max_length=20, choices=MISSED_RUN_CHOICES, default="skip")
    description = models.CharField(max_length=240, blank=True)
    next_run_at = models.DateTimeField(null=True, blank=True)
    last_run_at = models.DateTimeField(null=True, blank=True)
    last_status = models.CharField(max_length=24, blank=True)
    last_error = models.TextField(blank=True)
    last_execution_id = models.UUIDField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
