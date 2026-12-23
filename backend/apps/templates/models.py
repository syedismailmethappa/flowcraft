import uuid
from django.db import models


class WorkflowTemplate(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    slug = models.SlugField(unique=True, max_length=120)
    name = models.CharField(max_length=200)
    category = models.CharField(max_length=80)
    description = models.TextField()
    difficulty = models.CharField(max_length=20, default="Beginner")
    tags = models.JSONField(default=list, blank=True)
    required_credentials = models.JSONField(default=list, blank=True)
    nodes = models.JSONField(default=list)
    edges = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]
