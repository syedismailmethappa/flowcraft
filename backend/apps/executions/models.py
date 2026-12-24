import uuid
from django.conf import settings
from django.db import models
from apps.workflows.models import Workflow
from apps.workspaces.models import Workspace


class WorkflowExecution(models.Model):
    STATUS_CHOICES = [
        ("pending", "Pending"),
        ("running", "Running"),
        ("completed", "Completed"),
        ("failed", "Failed"),
        ("cancelled", "Cancelled"),
    ]
    ACTOR_TYPE_CHOICES = [
        ("user", "User"),
        ("schedule", "Schedule"),
        ("webhook", "Webhook"),
        ("system", "System"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="executions", db_index=True)
    workflow = models.ForeignKey(Workflow, on_delete=models.CASCADE, related_name="executions")
    workflow_name = models.CharField(max_length=200)
    workflow_version = models.PositiveIntegerField(default=1)
    trigger_type = models.CharField(max_length=40, default="manual")
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending", db_index=True)
    cancel_requested = models.BooleanField(default=False)
    idempotency_key = models.CharField(max_length=120, blank=True, db_index=True)
    initiated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="initiated_executions",
    )
    actor_type = models.CharField(max_length=24, choices=ACTOR_TYPE_CHOICES, default="user")
    actor_email_snapshot = models.EmailField(blank=True)
    celery_task_id = models.CharField(max_length=120, blank=True, db_index=True)
    claimed_at = models.DateTimeField(null=True, blank=True)
    worker_name = models.CharField(max_length=160, blank=True)
    trigger_input = models.JSONField(default=dict, blank=True)
    final_output = models.JSONField(null=True, blank=True)
    error_summary = models.TextField(null=True, blank=True)
    started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    duration_ms = models.IntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["workspace", "status"]),
            models.Index(fields=["status", "claimed_at"]),
        ]


class NodeExecution(models.Model):
    STATUS_CHOICES = [
        ("pending", "Pending"),
        ("running", "Running"),
        ("completed", "Completed"),
        ("failed", "Failed"),
        ("skipped", "Skipped"),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    execution = models.ForeignKey(WorkflowExecution, on_delete=models.CASCADE, related_name="node_executions")
    node_id = models.CharField(max_length=120)
    node_name = models.CharField(max_length=160)
    node_type = models.CharField(max_length=80)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="pending")
    started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    duration_ms = models.IntegerField(null=True, blank=True)
    retry_count = models.PositiveIntegerField(default=0)
    input_data = models.JSONField(null=True, blank=True)
    output_data = models.JSONField(null=True, blank=True)
    error_message = models.TextField(null=True, blank=True)

    class Meta:
        ordering = ["started_at", "node_id"]
