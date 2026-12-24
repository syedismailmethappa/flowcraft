from rest_framework import serializers
from apps.executions.models import NodeExecution, WorkflowExecution


class NodeExecutionSerializer(serializers.ModelSerializer):
    class Meta:
        model = NodeExecution
        fields = [
            "id",
            "node_id",
            "node_name",
            "node_type",
            "status",
            "started_at",
            "finished_at",
            "duration_ms",
            "retry_count",
            "input_data",
            "output_data",
            "error_message",
        ]


class WorkflowExecutionSerializer(serializers.ModelSerializer):
    workflow_id = serializers.UUIDField(read_only=True)
    executed_node_count = serializers.SerializerMethodField()
    node_executions = NodeExecutionSerializer(many=True, read_only=True)

    class Meta:
        model = WorkflowExecution
        fields = [
            "id",
            "workflow_id",
            "workflow_name",
            "workflow_version",
            "trigger_type",
            "actor_type",
            "actor_email_snapshot",
            "status",
            "cancel_requested",
            "started_at",
            "finished_at",
            "duration_ms",
            "executed_node_count",
            "error_summary",
            "final_output",
            "node_executions",
            "created_at",
        ]

    def get_executed_node_count(self, obj) -> int:
        return obj.node_executions.count()
