import uuid
from django.db import models
from apps.workspaces.models import Workspace


class Workflow(models.Model):
    STATUS_CHOICES = [("active", "Active"), ("inactive", "Inactive"), ("archived", "Archived")]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="workflows", db_index=True)
    name = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default="inactive", db_index=True)
    tags = models.JSONField(default=list, blank=True)
    current_version = models.PositiveIntegerField(default=1)
    graph_nodes = models.JSONField(default=list, blank=True)
    graph_edges = models.JSONField(default=list, blank=True)
    last_execution_at = models.DateTimeField(null=True, blank=True)
    last_execution_status = models.CharField(max_length=20, null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at"]
        indexes = [models.Index(fields=["workspace", "status"])]

    def __str__(self) -> str:
        return self.name


class WorkflowVersion(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workflow = models.ForeignKey(Workflow, on_delete=models.CASCADE, related_name="versions")
    version_number = models.PositiveIntegerField()
    nodes = models.JSONField(default=list)
    edges = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["workflow", "version_number"], name="uniq_workflow_version"),
        ]
        ordering = ["-version_number"]


class WorkflowNode(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workflow = models.ForeignKey(Workflow, on_delete=models.CASCADE, related_name="nodes")
    node_key = models.CharField(max_length=120)
    node_type = models.CharField(max_length=80)
    label = models.CharField(max_length=160)
    position_x = models.FloatField(default=0)
    position_y = models.FloatField(default=0)
    config = models.JSONField(default=dict, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["workflow", "node_key"], name="uniq_workflow_node_key"),
        ]


class WorkflowEdge(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workflow = models.ForeignKey(Workflow, on_delete=models.CASCADE, related_name="edges")
    edge_key = models.CharField(max_length=160)
    source_key = models.CharField(max_length=120)
    target_key = models.CharField(max_length=120)
    source_handle = models.CharField(max_length=60, null=True, blank=True)
    target_handle = models.CharField(max_length=60, null=True, blank=True)


class DataCollection(models.Model):
    """Workspace-isolated application-managed collection for Save Record / Read Records nodes."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    workspace = models.ForeignKey(Workspace, on_delete=models.CASCADE, related_name="data_collections")
    name = models.CharField(max_length=80)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["workspace", "name"], name="uniq_workspace_collection"),
        ]


class DataRecord(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    collection = models.ForeignKey(DataCollection, on_delete=models.CASCADE, related_name="records")
    data = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
