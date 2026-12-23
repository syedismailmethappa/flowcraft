from rest_framework import viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.common.workspace import get_user_workspace
from apps.executions.models import WorkflowExecution
from apps.executions.serializers import WorkflowExecutionSerializer


class WorkflowExecutionViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = WorkflowExecutionSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        ws = get_user_workspace(self.request.user)
        qs = WorkflowExecution.objects.filter(workspace=ws).prefetch_related("node_executions")
        status_param = self.request.query_params.get("status")
        if status_param in {"pending", "running", "completed", "failed", "cancelled"}:
            qs = qs.filter(status=status_param)
        return qs

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        execution = self.get_object()
        execution.cancel_requested = True
        if execution.status in {"pending", "running"}:
            execution.status = "cancelled"
        execution.save(update_fields=["cancel_requested", "status"])
        return Response(WorkflowExecutionSerializer(execution).data)
