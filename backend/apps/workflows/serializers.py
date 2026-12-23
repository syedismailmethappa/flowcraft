from rest_framework import serializers
from apps.workflows.models import Workflow


class WorkflowSerializer(serializers.ModelSerializer):
    nodes = serializers.JSONField(source="graph_nodes", required=False)
    edges = serializers.JSONField(source="graph_edges", required=False)
    version = serializers.IntegerField(source="current_version", read_only=True)
    node_count = serializers.SerializerMethodField()

    class Meta:
        model = Workflow
        fields = [
            "id",
            "name",
            "description",
            "status",
            "tags",
            "version",
            "nodes",
            "edges",
            "node_count",
            "last_execution_at",
            "last_execution_status",
            "created_at",
            "updated_at",
        ]

    def get_node_count(self, obj) -> int:
        return len(obj.graph_nodes or [])
